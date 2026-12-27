import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as x509 from '@peculiar/x509';
import request from 'supertest';
import { SessionClock } from '../src/modules/scheduling/sessions/session-clock.js';
import { DeviceCertificateAuthority } from '../src/modules/devices/certificate-authority.js';
import { DeviceChannel } from '../src/modules/devices/device-channel.js';
import { DeviceTelemetryService } from '../src/modules/devices/index.js';
import { PresenceMonitor } from '../src/modules/devices/telemetry/presence-monitor.js';
import {
  deviceKeyAndCsr,
  RecordingDeviceChannel,
} from './support/device-simulator.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));
const channel = new RecordingDeviceChannel();

describe('Physical Masters (e2e, UC-14, UC-15, SCN-07, SCN-08)', () => {
  let t: TestApp;
  let fx: Fixtures;
  let caPem: string;
  const http = () => request(t.app.getHttpServer());
  const telemetry = () => t.app.get(DeviceTelemetryService);

  beforeAll(async () => {
    const ca = await DeviceCertificateAuthority.generate('CN=Test Device CA');
    caPem = ca.certificatePem;
    t = await createTestApp({
      clock,
      overrides: [
        { provide: DeviceCertificateAuthority, useValue: ca.authority },
        { provide: DeviceChannel, useValue: channel },
      ],
    });
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  async function setUp() {
    clock.set('2026-11-09T05:00:00Z');
    const { id: tid } = await fx.institution();
    const admin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
    });
    const kaya = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
    });
    const as = {
      admin: {
        Authorization: `Bearer ${await t.token({ sub: admin.id, tid, roles: ['INSTITUTION_ADMIN'] })}`,
      },
      kaya: {
        Authorization: `Bearer ${await t.token({ sub: kaya.id, tid, roles: ['INSTRUCTOR'] })}`,
      },
    };
    const roomB204 = (
      await http()
        .post('/api/v1/rooms')
        .set(as.admin)
        .send({ name: 'B-204' })
        .expect(201)
    ).body;
    const roomA110 = (
      await http()
        .post('/api/v1/rooms')
        .set(as.admin)
        .send({ name: 'A-110' })
        .expect(201)
    ).body;
    return { tid, kaya, as, roomB204, roomA110 };
  }

  /** SCN-07: the device enrols, the admin claims it, the device picks up its certificate. */
  async function provision(
    as: { admin: Record<string, string> },
    roomId: string,
  ) {
    const serialNumber = `PM-${randomUUID().slice(0, 8).toUpperCase()}`;
    const pairingCode = 'K7Q2M9XD';
    const { csrPem, publicKeyHex } = await deviceKeyAndCsr();
    await http()
      .post('/api/v1/device-provisioning/enrolments')
      .send({ serialNumber, pairingCode, csrPem, firmwareVersion: '1.0.0' })
      .expect(202);
    const claimed = await http()
      .post('/api/v1/devices/claims')
      .set(as.admin)
      .send({ serialNumber, pairingCode: 'k7q2-m9xd', roomId })
      .expect(201);
    return {
      serialNumber,
      pairingCode,
      csrPem,
      publicKeyHex,
      device: claimed.body,
    };
  }

  it('registers a device and hands it a client certificate (SCN-07)', async () => {
    const { tid, as, roomB204 } = await setUp();
    const serialNumber = 'PM-ESP32C3-0001';
    const { csrPem, publicKeyHex } = await deviceKeyAndCsr();
    const enrol = (body: Record<string, unknown>) =>
      http()
        .post('/api/v1/device-provisioning/enrolments')
        .send({ serialNumber, firmwareVersion: '1.0.0', csrPem, ...body });

    expect(
      (await enrol({ pairingCode: 'K7Q2M9XI' }).expect(422)).body.code,
    ).toBe('PAIRING_CODE_FORMAT');
    expect(
      (
        await enrol({
          pairingCode: 'K7Q2M9XD',
          csrPem: `${'x'.repeat(120)}`,
        }).expect(422)
      ).body.code,
    ).toBe('CSR_INVALID');
    const enrolled = await enrol({ pairingCode: 'K7Q2-M9XD' }).expect(202);
    expect(enrolled.body.expiresAt).toBe('2026-11-09T05:15:00.000Z');

    const poll = () =>
      http()
        .post(`/api/v1/device-provisioning/enrolments/${serialNumber}/poll`)
        .send({ pairingCode: 'K7Q2M9XD' });
    expect((await poll().expect(202)).body).toEqual({
      status: 'PENDING',
      pollAfterSeconds: 5,
    });

    const wrong = await http()
      .post('/api/v1/devices/claims')
      .set(as.admin)
      .send({ serialNumber, pairingCode: 'AAAA2222', roomId: roomB204.id })
      .expect(422);
    expect(wrong.body.code).toBe('PAIRING_CODE_INVALID');

    clock.set('2026-11-09T05:10:00Z');
    const claimed = await http()
      .post('/api/v1/devices/claims')
      .set(as.admin)
      .send({ serialNumber, pairingCode: 'K7Q2M9XD', roomId: roomB204.id })
      .expect(201);
    expect(claimed.body).toMatchObject({
      serialNumber,
      roomName: 'B-204',
      state: 'CONNECTING',
      online: false,
      config: { desiredVersion: 1, reportedVersion: null },
    });
    const deviceId = claimed.body.id;

    const picked = (await poll().expect(200)).body;
    expect(picked).toMatchObject({
      status: 'CLAIMED',
      deviceId,
      mqtt: { topicRoot: `pv/v1/d/${deviceId}` },
    });
    expect(picked.caCertificatePem).toBe(caPem);
    const certificate = new x509.X509Certificate(picked.certificatePem);
    expect(certificate.subject).toBe(`CN=${deviceId}`);
    expect(
      await certificate.verify({
        publicKey: new x509.X509Certificate(caPem).publicKey,
        // Valid from the claim time of the test clock.
        date: new Date('2026-11-09T05:30:00Z'),
      }),
    ).toBe(true);
    expect(Buffer.from(certificate.publicKey.rawData).toString('hex')).toBe(
      publicKeyHex,
    );

    expect(
      (await enrol({ pairingCode: 'K7Q2M9XD' }).expect(409)).body.code,
    ).toBe('DEVICE_ALREADY_REGISTERED');
    expect(channel.lastSchedule(deviceId)).toBeDefined();
    expect(
      await t.prisma.auditEntry.count({
        where: { institutionId: tid, action: 'DEVICE_REGISTERED' },
      }),
    ).toBe(1);

    // One Physical Master per room.
    const second = await deviceKeyAndCsr();
    await http()
      .post('/api/v1/device-provisioning/enrolments')
      .send({
        serialNumber: 'PM-ESP32C3-0002',
        pairingCode: 'AB12CD34',
        csrPem: second.csrPem,
        firmwareVersion: '1.0.0',
      })
      .expect(202);
    const busy = await http()
      .post('/api/v1/devices/claims')
      .set(as.admin)
      .send({
        serialNumber: 'PM-ESP32C3-0002',
        pairingCode: 'AB12CD34',
        roomId: roomB204.id,
      })
      .expect(409);
    expect(busy.body.code).toBe('ROOM_HAS_DEVICE');
  });

  it('opens and closes alerts from presence and Safe Hold (SCN-08, UC-15 2a)', async () => {
    const { as, roomB204 } = await setUp();
    const { device } = await provision(as, roomB204.id);
    const alerts = async () =>
      (
        await http().get('/api/v1/device-alerts').set(as.admin).expect(200)
      ).body.filter((a: { deviceId: string }) => a.deviceId === device.id) as {
        id: string;
        type: string;
        status: string;
      }[];

    await telemetry().handleStatus(device.id, {
      state: 'READY',
      firmwareVersion: '1.0.0',
      timeSource: 'SNTP',
    });
    expect(
      (
        await http()
          .get(`/api/v1/devices/${device.id}`)
          .set(as.admin)
          .expect(200)
      ).body,
    ).toMatchObject({
      state: 'READY',
      online: true,
      timeSource: 'SNTP',
    });

    // Default limit 15 min: silent from 05:00 until 05:20.
    clock.set('2026-11-09T05:20:00Z');
    await t.app.get(PresenceMonitor).tick();
    await t.app.get(PresenceMonitor).tick();
    expect((await alerts()).map((a) => [a.type, a.status])).toEqual([
      ['DEVICE_OFFLINE', 'OPEN'],
    ]);
    expect(
      (await http().get(`/api/v1/devices/${device.id}`).set(as.admin)).body
        .online,
    ).toBe(false);

    // After a power cut the device has no reliable time and enters Safe Hold.
    await telemetry().handleStatus(device.id, {
      state: 'SAFE_HOLD',
      timeSource: 'NONE',
    });
    const safeHold = await alerts();
    expect(safeHold.map((a) => [a.type, a.status])).toEqual([
      ['SAFE_HOLD', 'OPEN'],
    ]);
    const acknowledged = await http()
      .post(`/api/v1/device-alerts/${safeHold[0].id}/acknowledge`)
      .set(as.admin)
      .expect(200);
    expect(acknowledged.body.status).toBe('ACKNOWLEDGED');

    // The network returns, the device synchronises and is ready again: the alert closes by itself.
    await telemetry().handleStatus(device.id, {
      state: 'READY',
      timeSource: 'SNTP',
    });
    expect(await alerts()).toEqual([]);
    await telemetry().handleStatus(device.id, { state: 'NOT_A_STATE' });
    expect(
      (await http().get(`/api/v1/devices/${device.id}`).set(as.admin)).body
        .state,
    ).toBe('READY');
  });

  it('versions the configuration and gives the device the windows the session clock will use', async () => {
    const { as, kaya, roomB204, roomA110 } = await setUp();
    const { device } = await provision(as, roomB204.id);

    const configured = await http()
      .patch(`/api/v1/devices/${device.id}/config`)
      .set(as.admin)
      .send({ txPowerDbm: 4, displayMode: 'MINIMAL' })
      .expect(202);
    expect(configured.body.config).toMatchObject({
      desiredVersion: 2,
      reportedVersion: null,
      txPowerDbm: 4,
    });
    expect(channel.configs.at(-1)).toMatchObject({
      deviceId: device.id,
      config: { configVersion: 2, txPowerDbm: 4 },
    });
    await telemetry().handleStatus(device.id, {
      state: 'READY',
      configVersion: 2,
    });
    expect(
      (await http().get(`/api/v1/devices/${device.id}`).set(as.admin)).body
        .config.reportedVersion,
    ).toBe(2);

    // A Physical Master lecture in B-204 and a Mobile Master lecture in A-110.
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as.admin)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-15' })
        .expect(201)
    ).body;
    const course = (
      await http()
        .post('/api/v1/courses')
        .set(as.admin)
        .send({ termId: term.id, code: 'COMP4902', title: 'GP' })
        .expect(201)
    ).body;
    await http()
      .put(`/api/v1/courses/${course.id}/instructors`)
      .set(as.admin)
      .send({ userIds: [kaya.id] })
      .expect(200);
    for (const slot of [
      { dayOfWeek: 1, roomId: roomB204.id, masterType: 'PHYSICAL' },
      { dayOfWeek: 3, roomId: roomA110.id, masterType: 'MOBILE' },
    ]) {
      await http()
        .post(`/api/v1/courses/${course.id}/timetable-slots`)
        .set(as.admin)
        .send({
          ...slot,
          startTime: '09:00',
          endTime: '09:40',
          instructorUserId: kaya.id,
        })
        .expect(201);
    }
    await http()
      .post(`/api/v1/terms/${term.id}/session-generation`)
      .set(as.admin)
      .expect(200);

    await http()
      .post(`/api/v1/devices/${device.id}/resync`)
      .set(as.admin)
      .expect(202);
    expect(channel.commands.at(-1)).toMatchObject({
      deviceId: device.id,
      command: { type: 'RESYNC' },
    });
    const schedule = channel.lastSchedule(device.id)!;
    expect(schedule.sessions).toHaveLength(1);
    const [planned] = schedule.sessions;
    expect(planned).toMatchObject({
      courseCode: 'COMP4902',
      courseTitle: 'GP',
      instructorName: 'Test User',
      startsAt: '2026-11-09T06:00:00.000Z',
      toleranceMinutes: 5,
    });
    expect(Buffer.from(planned.identifierSecret, 'base64')).toHaveLength(32);

    // The session clock starts the lecture; its windows are exactly the ones the device already had.
    clock.set('2026-11-09T06:00:20Z');
    await t.app.get(SessionClock).tick();
    const started = await http()
      .get(`/api/v1/sessions/${planned.sessionId}`)
      .set(as.kaya)
      .expect(200);
    expect(started.body.windows).toEqual(planned.windows);
  });

  it('restarts a reporting device and lists its commands with the answers (UC-15)', async () => {
    const { as, tid, roomB204 } = await setUp();
    const { device } = await provision(as, roomB204.id);
    const reboot = () =>
      http().post(`/api/v1/devices/${device.id}/reboot`).set(as.admin);

    // Never reported: the broker would hold the command until it connects.
    expect((await reboot().expect(409)).body.code).toBe('DEVICE_NOT_REPORTING');

    await telemetry().handleStatus(device.id, { state: 'READY' });
    const { commandId } = (await reboot().expect(202)).body;
    expect(channel.commands.at(-1)).toEqual({
      deviceId: device.id,
      command: { cmdId: commandId, type: 'REBOOT' },
    });
    const audit = await t.prisma.auditEntry.findFirst({
      where: { institutionId: tid, action: 'DEVICE_REBOOT_REQUESTED' },
    });
    expect(audit).toMatchObject({
      entityType: 'PhysicalMaster',
      entityId: device.id,
    });

    const commands = async () =>
      (
        await http()
          .get(`/api/v1/devices/${device.id}/commands`)
          .set(as.admin)
          .expect(200)
      ).body as {
        id: string;
        type: string;
        status: string;
        error: string | null;
      }[];
    expect(await commands()).toMatchObject([
      { id: commandId, type: 'REBOOT', status: 'SENT', error: null },
    ]);

    // The device answers on cmd/ack before it restarts; a resync it rejects shows its reason.
    await telemetry().handleCommandAck(device.id, {
      cmdId: commandId,
      result: 'OK',
    });
    const resync = (
      await http()
        .post(`/api/v1/devices/${device.id}/resync`)
        .set(as.admin)
        .expect(202)
    ).body;
    await telemetry().handleCommandAck(device.id, {
      cmdId: resync.commandId,
      result: 'ERROR',
      error: 'busy',
    });
    expect((await commands()).map((c) => [c.type, c.status, c.error])).toEqual([
      ['RESYNC', 'FAILED', 'busy'],
      ['REBOOT', 'ACKNOWLEDGED', null],
    ]);

    // A silent device cannot be restarted; other institutions see nothing.
    clock.set('2026-11-09T05:30:00Z');
    expect((await reboot().expect(409)).body.code).toBe('DEVICE_NOT_REPORTING');
    const other = await fx.institution();
    const otherAdmin = await fx.user({
      memberships: [{ institutionId: other.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const otherAuth = {
      Authorization: `Bearer ${await t.token({ sub: otherAdmin.id, tid: other.id, roles: ['INSTITUTION_ADMIN'] })}`,
    };
    await http()
      .post(`/api/v1/devices/${device.id}/reboot`)
      .set(otherAuth)
      .expect(404);
    await http()
      .get(`/api/v1/devices/${device.id}/commands`)
      .set(otherAuth)
      .expect(404);
    await http()
      .post(`/api/v1/devices/${device.id}/reboot`)
      .set(as.kaya)
      .expect(403);
  });

  it("lets a session's instructor reach the device in its room (I10)", async () => {
    const { as, tid, kaya, roomB204, roomA110 } = await setUp();
    const { device } = await provision(as, roomB204.id);
    const aydin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
    });
    const asAydin = {
      Authorization: `Bearer ${await t.token({ sub: aydin.id, tid, roles: ['INSTRUCTOR'] })}`,
    };
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as.admin)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-10' })
        .expect(201)
    ).body;
    const course = (
      await http()
        .post('/api/v1/courses')
        .set(as.admin)
        .send({ termId: term.id, code: 'COMP4902', title: 'GP' })
        .expect(201)
    ).body;
    await http()
      .put(`/api/v1/courses/${course.id}/instructors`)
      .set(as.admin)
      .send({ userIds: [kaya.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    const session = await t.prisma.attendanceSession.findFirstOrThrow({
      where: { courseId: course.id },
    });
    const path = `/api/v1/sessions/${session.id}/device`;

    const seen = await http().get(path).set(as.kaya).expect(200);
    expect(seen.body).toMatchObject({
      id: device.id,
      roomName: 'B-204',
      online: false,
    });
    expect(seen.body.certificate).toBeUndefined();
    // The device serves other lectures too: no commands long before this one.
    clock.set(
      new Date(session.startsAt.getTime() - 60 * 60_000).toISOString(),
    );
    expect(
      (await http().post(`${path}/commands/reboot`).set(as.kaya).expect(409))
        .body.code,
    ).toBe('SESSION_NOT_NEAR');
    clock.set(
      new Date(session.startsAt.getTime() - 10 * 60_000).toISOString(),
    );
    // Silent device: only a resync may wait at the broker.
    expect(
      (await http().post(`${path}/commands/identify`).set(as.kaya).expect(409))
        .body.code,
    ).toBe('DEVICE_NOT_REPORTING');
    await http().post(`${path}/commands/resync`).set(as.kaya).expect(202);

    await telemetry().handleStatus(device.id, { state: 'SAFE_HOLD' });
    expect((await http().get(path).set(as.kaya).expect(200)).body).toMatchObject(
      { online: true, state: 'SAFE_HOLD' },
    );
    const { commandId } = (
      await http().post(`${path}/commands/reboot`).set(as.kaya).expect(202)
    ).body;
    expect(channel.commands.at(-1)).toEqual({
      deviceId: device.id,
      command: { cmdId: commandId, type: 'REBOOT' },
    });
    expect(
      await t.prisma.auditEntry.findFirst({
        where: {
          institutionId: tid,
          action: 'DEVICE_REBOOT_REQUESTED',
          actorId: kaya.id,
        },
      }),
    ).not.toBeNull();
    await http().post(`${path}/commands/format`).set(as.kaya).expect(404);

    // Other instructors and other rooms.
    await http().get(path).set(asAydin).expect(403);
    await http()
      .patch(`/api/v1/sessions/${session.id}`)
      .set(as.kaya)
      .send({ roomId: roomA110.id })
      .expect(200);
    expect((await http().get(path).set(as.kaya).expect(404)).body.code).toBe(
      'NO_DEVICE_IN_ROOM',
    );
  });

  it('asks a reporting device to identify itself (UC-14, UC-15)', async () => {
    const { as, tid, roomB204 } = await setUp();
    const { device } = await provision(as, roomB204.id);
    const identify = () =>
      http().post(`/api/v1/devices/${device.id}/identify`).set(as.admin);

    // Never reported: stale requests must not pile up at the broker.
    expect((await identify().expect(409)).body.code).toBe(
      'DEVICE_NOT_REPORTING',
    );

    await telemetry().handleStatus(device.id, { state: 'READY' });
    const { commandId } = (await identify().expect(202)).body;
    expect(channel.commands.at(-1)).toEqual({
      deviceId: device.id,
      command: { cmdId: commandId, type: 'IDENTIFY' },
    });
    const audit = await t.prisma.auditEntry.findFirst({
      where: { institutionId: tid, action: 'DEVICE_IDENTIFY_REQUESTED' },
    });
    expect(audit).toMatchObject({
      entityType: 'PhysicalMaster',
      entityId: device.id,
      data: { commandId },
    });

    await telemetry().handleCommandAck(device.id, {
      cmdId: commandId,
      result: 'OK',
    });
    const history = (
      await http()
        .get(`/api/v1/devices/${device.id}/commands`)
        .set(as.admin)
        .expect(200)
    ).body as { id: string; type: string; status: string }[];
    expect(history).toMatchObject([
      { id: commandId, type: 'IDENTIFY', status: 'ACKNOWLEDGED' },
    ]);

    // The admin found it and stops the flashing early.
    const stop = (
      await http()
        .post(`/api/v1/devices/${device.id}/identify/stop`)
        .set(as.admin)
        .expect(202)
    ).body.commandId as string;
    expect(channel.commands.at(-1)).toEqual({
      deviceId: device.id,
      command: { cmdId: stop, type: 'IDENTIFY_STOP' },
    });
    expect(
      await t.prisma.auditEntry.count({
        where: { institutionId: tid, action: 'DEVICE_IDENTIFY_STOPPED' },
      }),
    ).toBe(1);

    // Silent again; other institutions see nothing; instructors may not ask.
    clock.set('2026-11-09T05:30:00Z');
    expect((await identify().expect(409)).body.code).toBe(
      'DEVICE_NOT_REPORTING',
    );
    const other = await fx.institution();
    const otherAdmin = await fx.user({
      memberships: [{ institutionId: other.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    await http()
      .post(`/api/v1/devices/${device.id}/identify`)
      .set({
        Authorization: `Bearer ${await t.token({ sub: otherAdmin.id, tid: other.id, roles: ['INSTITUTION_ADMIN'] })}`,
      })
      .expect(404);
    await http()
      .post(`/api/v1/devices/${device.id}/identify`)
      .set(as.kaya)
      .expect(403);
    // Only the identify and the stop above were recorded.
    expect(
      await t.prisma.deviceCommand.count({ where: { deviceId: device.id } }),
    ).toBe(2);
  });

  it('decommissions a device, revoking its certificate', async () => {
    const { as, roomB204, tid } = await setUp();
    const { device, serialNumber, csrPem } = await provision(as, roomB204.id);
    const other = await fx.institution();
    const otherAdmin = await fx.user({
      memberships: [{ institutionId: other.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const otherAuth = {
      Authorization: `Bearer ${await t.token({ sub: otherAdmin.id, tid: other.id, roles: ['INSTITUTION_ADMIN'] })}`,
    };

    await http().get(`/api/v1/devices/${device.id}`).set(otherAuth).expect(404);
    await http()
      .post(`/api/v1/devices/${device.id}/decommission`)
      .set(as.admin)
      .expect(204);
    await http().get(`/api/v1/devices/${device.id}`).set(as.admin).expect(404);
    const certificates = await t.prisma.deviceCertificate.findMany({
      where: { deviceId: device.id },
    });
    expect(certificates.every((c) => c.revokedAt !== null)).toBe(true);
    expect(
      await t.prisma.auditEntry.count({
        where: { institutionId: tid, action: 'DEVICE_DECOMMISSIONED' },
      }),
    ).toBe(1);

    // The same hardware can be registered again.
    await http()
      .post('/api/v1/device-provisioning/enrolments')
      .send({
        serialNumber,
        pairingCode: 'ZZ99YY88',
        csrPem,
        firmwareVersion: '1.0.1',
      })
      .expect(202);
  });
});
