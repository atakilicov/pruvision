import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { DeviceChannel } from '../src/modules/devices/device-channel.js';
import {
  OTA_STATUS_REPORTED,
  type OtaStatusReportedEvent,
} from '../src/modules/devices/events.js';
import { DeviceTelemetryService } from '../src/modules/devices/telemetry/device-telemetry.service.js';
import { Outbox } from '../src/shared/outbox/outbox.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { RecordingDeviceChannel } from './support/device-simulator.js';
import { Fixtures, PASSWORD } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';

const channel = new RecordingDeviceChannel();

describe('Platform API (e2e, UC-18, UC-19)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());
  const drain = () => t.app.get(OutboxRelay).drain();
  let superadmin: { id: string; email: string };
  let systemAdmin: { id: string; email: string };
  const as: Record<string, { Authorization: string }> = {};
  const releaseVersions: string[] = [];

  beforeAll(async () => {
    t = await createTestApp({
      overrides: [{ provide: DeviceChannel, useValue: channel }],
    });
    fx = new Fixtures(t.prisma);
    superadmin = await fx.user({ platformRoles: ['SUPERADMIN'] });
    systemAdmin = await fx.user({ platformRoles: ['SYSTEM_ADMIN'] });
    const bearer = async (
      sub: string,
      prole: ('SUPERADMIN' | 'SYSTEM_ADMIN')[],
    ) => ({
      Authorization: `Bearer ${await t.token({ sub, prole })}`,
    });
    as.superadmin = await bearer(superadmin.id, ['SUPERADMIN']);
    as.systemAdmin = await bearer(systemAdmin.id, ['SYSTEM_ADMIN']);
  });

  afterAll(async () => {
    const releases = await t.prisma.firmwareRelease.findMany({
      where: { version: { in: releaseVersions } },
      select: { id: true },
    });
    const releaseIds = releases.map((r) => r.id);
    await t.prisma.firmwareRollout.deleteMany({
      where: { releaseId: { in: releaseIds } },
    });
    await t.prisma.firmwareRelease.deleteMany({
      where: { id: { in: releaseIds } },
    });
    await t.prisma.platformSetting.deleteMany({});
    await fx.cleanUp();
    await t.app.close();
  });

  it('creates, renames, suspends and reactivates institutions (UC-19 1–3, 2a)', async () => {
    const adminEmail = `admin-${randomUUID()}@test.local`;
    fx.track(adminEmail);
    const name = `Işık Üniversitesi ${randomUUID().slice(0, 6)}`;
    const created = await http()
      .post('/api/v1/platform/institutions')
      .set(as.superadmin)
      .send({ name, firstAdmin: { email: adminEmail, fullName: 'Ayşe Kara' } })
      .expect(201);
    fx.institutionIds.push(created.body.id);
    expect(created.body).toMatchObject({
      name,
      status: 'ACTIVE',
      members: 1,
      devices: 0,
      admins: [], // invited, not yet active
    });
    expect(created.body.slug).toMatch(/^isik-universitesi-/);
    expect(t.mailbox.lastTo(adminEmail)?.subject).toContain(name);
    const settings = await t.prisma.institutionSettings.findUnique({
      where: { institutionId: created.body.id },
    });
    expect(settings?.timeZone).toBe('Europe/Istanbul');

    const duplicate = await http()
      .post('/api/v1/platform/institutions')
      .set(as.superadmin)
      .send({
        name: 'Other',
        slug: created.body.slug,
        firstAdmin: { email: adminEmail, fullName: 'X' },
      })
      .expect(409);
    expect(duplicate.body.code).toBe('INSTITUTION_SLUG_TAKEN');

    // The admin accepts and becomes active.
    await http()
      .post(`/api/v1/auth/invitations/${t.mailbox.tokenFor(adminEmail)}/accept`)
      .send({ password: PASSWORD })
      .expect(204);
    const renamed = await http()
      .patch(`/api/v1/platform/institutions/${created.body.id}`)
      .set(as.superadmin)
      .send({ name: `${name} (Pilot)` })
      .expect(200);
    expect(renamed.body.admins).toEqual(['Ayşe Kara']);

    await http()
      .post(`/api/v1/platform/institutions/${created.body.id}/suspend`)
      .set(as.superadmin)
      .expect(200);
    const blocked = await http()
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: PASSWORD })
      .expect(403);
    expect(blocked.body.code).toBe('MEMBERSHIP_INACTIVE');
    const reactivated = await http()
      .post(`/api/v1/platform/institutions/${created.body.id}/reactivate`)
      .set(as.superadmin)
      .expect(200);
    expect(reactivated.body.status).toBe('ACTIVE');
    await http()
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: PASSWORD })
      .expect(200);

    const log = (
      await http()
        .get('/api/v1/platform/audit-log')
        .query({ entityId: created.body.id })
        .set(as.superadmin)
        .expect(200)
    ).body;
    expect(log.items.map((e: { action: string }) => e.action)).toEqual([
      'INSTITUTION_REACTIVATED',
      'INSTITUTION_SUSPENDED',
      'INSTITUTION_RENAMED',
      'INSTITUTION_CREATED',
    ]);

    // System Admins operate devices, not tenants.
    await http()
      .get('/api/v1/platform/institutions')
      .set(as.systemAdmin)
      .expect(403);
  });

  it('manages platform staff and settings (UC-19 step 4)', async () => {
    const existing = await fx.user({});
    const granted = await http()
      .post('/api/v1/platform/admins')
      .set(as.superadmin)
      .send({
        email: existing.email,
        fullName: 'Ignored',
        role: 'SYSTEM_ADMIN',
      })
      .expect(201);
    expect(granted.body.outcome).toBe('GRANTED');

    const newcomer = `ops-${randomUUID()}@test.local`;
    fx.track(newcomer);
    const invited = await http()
      .post('/api/v1/platform/admins')
      .set(as.superadmin)
      .send({ email: newcomer, fullName: 'Ops Person', role: 'SYSTEM_ADMIN' })
      .expect(201);
    expect(invited.body.outcome).toBe('INVITED');
    let staff = (
      await http().get('/api/v1/platform/admins').set(as.superadmin).expect(200)
    ).body;
    expect(staff).toContainEqual({
      userId: null,
      email: newcomer,
      fullName: null,
      roles: ['SYSTEM_ADMIN'],
      status: 'INVITED',
    });

    await http()
      .post(`/api/v1/auth/invitations/${t.mailbox.tokenFor(newcomer)}/accept`)
      .send({ password: PASSWORD })
      .expect(204);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: newcomer, password: PASSWORD })
      .expect(200);
    staff = (
      await http().get('/api/v1/platform/admins').set(as.superadmin).expect(200)
    ).body;
    const account = staff.find(
      (s: { email: string; status: string }) => s.email === newcomer,
    );
    expect(account).toMatchObject({
      status: 'ACTIVE',
      roles: ['SYSTEM_ADMIN'],
    });

    await http()
      .delete(`/api/v1/platform/admins/${account.userId}/roles/SYSTEM_ADMIN`)
      .set(as.superadmin)
      .expect(204);
    if (
      (await t.prisma.platformRoleAssignment.count({
        where: { role: 'SUPERADMIN' },
      })) === 1
    ) {
      const last = await http()
        .delete(`/api/v1/platform/admins/${superadmin.id}/roles/SUPERADMIN`)
        .set(as.superadmin)
        .expect(409);
      expect(last.body.code).toBe('LAST_SUPERADMIN');
    }

    expect(
      (
        await http()
          .get('/api/v1/platform/settings')
          .set(as.superadmin)
          .expect(200)
      ).body,
    ).toEqual({
      supportEmail: null,
      maintenanceNotice: null,
      minMobileAppVersion: null,
      firmwareLinkMinutes: 60,
    });
    const changed = await http()
      .patch('/api/v1/platform/settings')
      .set(as.superadmin)
      .send({ supportEmail: 'destek@pruvision.local', firmwareLinkMinutes: 30 })
      .expect(200);
    expect(changed.body).toMatchObject({
      supportEmail: 'destek@pruvision.local',
      firmwareLinkMinutes: 30,
    });
    await http()
      .patch('/api/v1/platform/settings')
      .set(as.superadmin)
      .send({ firmwareLinkMinutes: 1 })
      .expect(400);
  });

  it('reports health and fleet, and rolls firmware out to a pilot group (UC-18, 4a)', async () => {
    const tid = (await fx.institution('Fleet University')).id;
    const device = await t.prisma.physicalMaster.create({
      data: {
        institutionId: tid,
        serialNumber: `PV-${randomUUID().slice(0, 8)}`,
        state: 'READY',
        firmwareVersion: '1.1.4',
        lastSeenAt: new Date(),
      },
    });

    const health = (
      await http()
        .get('/api/v1/platform/health')
        .set(as.systemAdmin)
        .expect(200)
    ).body;
    expect(health).toMatchObject({
      database: { status: 'OK' },
      mqtt: { status: 'DISABLED' },
    });
    expect(health.devices.total).toBeGreaterThanOrEqual(1);

    const fleet = (
      await http().get('/api/v1/platform/fleet').set(as.systemAdmin).expect(200)
    ).body;
    expect(
      fleet.institutions.find(
        (i: { institutionId: string }) => i.institutionId === tid,
      ),
    ).toEqual({
      institutionId: tid,
      institutionName: 'Fleet University',
      total: 1,
      online: 1,
      byState: { READY: 1 },
      byFirmware: { '1.1.4': 1 },
    });
    const pilot = (
      await http()
        .get('/api/v1/platform/fleet/devices')
        .query({ institutionId: tid })
        .set(as.systemAdmin)
        .expect(200)
    ).body;
    expect(pilot).toHaveLength(1);
    expect(Object.keys(pilot[0])).not.toContain('roomId');

    const version = `9.${Date.now() % 1000}.0`;
    releaseVersions.push(version);
    const image = Buffer.from('firmware image bytes');
    const sha256 = createHash('sha256').update(image).digest('hex');
    const upload = (sha: string) =>
      http()
        .post('/api/v1/platform/firmware-releases')
        .set(as.systemAdmin)
        .field('version', version)
        .field('sha256', sha)
        .field('signature', Buffer.from('signature').toString('base64'))
        .attach('image', image, 'pruvision.bin');
    expect((await upload('0'.repeat(64)).expect(422)).body.code).toBe(
      'FIRMWARE_HASH_MISMATCH',
    );
    const release = (await upload(sha256).expect(201)).body;
    expect((await upload(sha256).expect(409)).body.code).toBe(
      'FIRMWARE_VERSION_EXISTS',
    );

    const missing = await http()
      .post('/api/v1/platform/firmware-rollouts')
      .set(as.systemAdmin)
      .send({ releaseId: release.id, deviceIds: [randomUUID()] })
      .expect(422);
    expect(missing.body.code).toBe('DEVICES_NOT_FOUND');

    const rollout = (
      await http()
        .post('/api/v1/platform/firmware-rollouts')
        .set(as.systemAdmin)
        .send({ releaseId: release.id, deviceIds: [device.id] })
        .expect(201)
    ).body;
    expect(rollout.progress).toEqual({
      total: 1,
      pending: 1,
      downloading: 0,
      succeeded: 0,
      failed: 0,
    });
    const offer = channel.offers.find((o) => o.deviceId === device.id)!.offer;
    expect(offer).toMatchObject({ rolloutId: rollout.id, version, sha256 });

    // The device downloads the image with the link from the offer.
    const link = new URL(offer.url);
    const downloaded = await http()
      .get(link.pathname + link.search)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((downloaded.body as Buffer).equals(image)).toBe(true);
    await http().get(`${link.pathname}?token=forged`).expect(401);

    // 4a: the new image does not boot; the device rolls back and reports it.
    const report = async (
      event: Omit<OtaStatusReportedEvent, 'deviceId' | 'rolloutId'>,
    ) => {
      await t.app
        .get(DeviceTelemetryService)
        .handleOtaResult(device.id, event.result);
      await t.app
        .get(Outbox)
        .publish<OtaStatusReportedEvent>(
          OTA_STATUS_REPORTED,
          { deviceId: device.id, rolloutId: rollout.id, ...event },
          tid,
        );
      await drain();
    };
    await report({ phase: 'DOWNLOADING' });
    await report({ phase: 'BOOT', result: 'ROLLED_BACK', error: 'boot loop' });
    await report({ phase: 'DOWNLOADING' }); // late, out of order
    const result = (
      await http()
        .get(`/api/v1/platform/firmware-rollouts/${rollout.id}`)
        .set(as.systemAdmin)
        .expect(200)
    ).body;
    expect(result.targets).toEqual([
      expect.objectContaining({
        deviceId: device.id,
        status: 'ROLLED_BACK',
        error: 'boot loop',
      }),
    ]);
    expect(result.progress.failed).toBe(1);
    const alert = await t.prisma.deviceAlert.findFirst({
      where: { deviceId: device.id, type: 'OTA_FAILED', status: 'OPEN' },
    });
    expect(alert).not.toBeNull();

    const releases = (
      await http()
        .get('/api/v1/platform/firmware-releases')
        .set(as.systemAdmin)
        .expect(200)
    ).body;
    expect(
      releases.find((r: { version: string }) => r.version === version).progress
        .failed,
    ).toBe(1);
  });
});
