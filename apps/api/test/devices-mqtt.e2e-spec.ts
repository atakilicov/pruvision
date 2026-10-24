import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { Aedes } from 'aedes';
import mqtt, { type MqttClient } from 'mqtt';
import request from 'supertest';
import { DeviceCertificateAuthority } from '../src/modules/devices/certificate-authority.js';
import { MQTT_OPTIONS } from '../src/modules/devices/mqtt/mqtt-connection.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { deviceKeyAndCsr } from './support/device-simulator.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, type TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));

/** A Physical Master as seen by the broker: subscribes to its topics, records what it receives. */
class SimulatedDevice {
  readonly received: { suffix: string; body: string }[] = [];

  private constructor(
    readonly id: string,
    private readonly client: MqttClient,
  ) {}

  static async connect(port: number, id: string): Promise<SimulatedDevice> {
    const client = await mqtt.connectAsync(`mqtt://localhost:${port}`, {
      clientId: id,
      protocolVersion: 4,
    });
    const device = new SimulatedDevice(id, client);
    client.on('message', (topic, payload) =>
      device.received.push({
        suffix: topic.slice(`pv/v1/d/${id}/`.length),
        body: payload.toString(),
      }),
    );
    await client.subscribeAsync(
      ['schedule', 'config/desired', 'cmd', 'time/res', 'ota'].map(
        (s) => `pv/v1/d/${id}/${s}`,
      ),
      { qos: 1 },
    );
    return device;
  }

  send(suffix: string, body: unknown): Promise<unknown> {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    return this.client.publishAsync(`pv/v1/d/${this.id}/${suffix}`, payload, {
      qos: 1,
    });
  }

  /** The latest message on a topic, waiting for it if needed. */
  async last(
    suffix: string,
    matches: (body: string) => boolean = () => true,
  ): Promise<string> {
    return vi.waitFor(
      () => {
        const message = this.received
          .filter((m) => m.suffix === suffix && matches(m.body))
          .at(-1);
        if (!message) throw new Error(`no ${suffix} yet`);
        return message.body;
      },
      { timeout: 3000, interval: 20 },
    );
  }

  close(): Promise<void> {
    return this.client.endAsync();
  }
}

describe('Physical Master over MQTT (e2e, api-design §8)', () => {
  let broker: Aedes;
  let server: Server;
  let port: number;
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  beforeAll(async () => {
    broker = await Aedes.createBroker();
    server = createServer(broker.handle);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    port = (server.address() as { port: number }).port;
    t = await createTestApp({
      clock,
      overrides: [
        {
          provide: DeviceCertificateAuthority,
          useValue: (await DeviceCertificateAuthority.generate()).authority,
        },
        {
          provide: MQTT_OPTIONS,
          useValue: { url: `mqtt://localhost:${port}` },
        },
      ],
    });
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
    await new Promise<void>((resolve) => broker.close(() => resolve()));
    server.close();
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
      Authorization: `Bearer ${await t.token({ sub: admin.id, tid, roles: ['INSTITUTION_ADMIN'] })}`,
    };
    const room = (
      await http()
        .post('/api/v1/rooms')
        .set(as)
        .send({ name: 'B-204' })
        .expect(201)
    ).body;

    const serialNumber = `PM-${randomUUID().slice(0, 8).toUpperCase()}`;
    await http()
      .post('/api/v1/device-provisioning/enrolments')
      .send({
        serialNumber,
        pairingCode: 'K7Q2M9XD',
        csrPem: (await deviceKeyAndCsr()).csrPem,
        firmwareVersion: '1.0.0',
      })
      .expect(202);
    const deviceId = (
      await http()
        .post('/api/v1/devices/claims')
        .set(as)
        .send({ serialNumber, pairingCode: 'K7Q2M9XD', roomId: room.id })
        .expect(201)
    ).body.id as string;
    return { tid, as, kaya, room, deviceId };
  }

  const deviceState = (as: Record<string, string>, id: string) =>
    http()
      .get(`/api/v1/devices/${id}`)
      .set(as)
      .expect(200)
      .then((r) => r.body);

  it('delivers the retained schedule and processes status, time and config messages', async () => {
    const { as, deviceId } = await setUp();
    // Connecting after the claim: the retained schedule arrives at once.
    const device = await SimulatedDevice.connect(port, deviceId);
    const schedule = JSON.parse(await device.last('schedule'));
    expect(schedule).toMatchObject({ sessions: [] });
    expect(typeof schedule.scheduleVersion).toBe('number');
    // So is the initial configuration, before any admin change.
    expect(JSON.parse(await device.last('config/desired'))).toMatchObject({
      configVersion: 1,
    });

    await device.send('status', {
      state: 'READY',
      firmwareVersion: '1.0.1',
      timeSource: 'SNTP',
      configVersion: 1,
    });
    await vi.waitFor(async () =>
      expect(await deviceState(as, deviceId)).toMatchObject({
        state: 'READY',
        online: true,
        firmwareVersion: '1.0.1',
      }),
    );

    // Malformed payloads and the Last Will are ignored.
    await device.send('status', '{not json');
    await device.send('status', { state: 'OFFLINE' });
    await device.send('time/req', { seq: 7, deviceTs: 123 });
    expect(JSON.parse(await device.last('time/res'))).toEqual({
      seq: 7,
      deviceTs: 123,
      serverTs: clock.now().getTime(),
    });
    expect((await deviceState(as, deviceId)).state).toBe('READY');

    await http()
      .patch(`/api/v1/devices/${deviceId}/config`)
      .set(as)
      .send({ txPowerDbm: 6 })
      .expect(202);
    expect(JSON.parse(await device.last('config/desired'))).toMatchObject({
      configVersion: 2,
      txPowerDbm: 6,
    });
    await device.send('config/reported', { configVersion: 2 });
    await vi.waitFor(async () =>
      expect((await deviceState(as, deviceId)).config.reportedVersion).toBe(2),
    );
    await device.close();
  });

  it('acknowledges commands and republishes the schedule when sessions change', async () => {
    const { as, kaya, room, deviceId } = await setUp();
    const device = await SimulatedDevice.connect(port, deviceId);

    const { commandId } = (
      await http()
        .post(`/api/v1/devices/${deviceId}/resync`)
        .set(as)
        .expect(202)
    ).body;
    expect(JSON.parse(await device.last('cmd'))).toEqual({
      cmdId: commandId,
      type: 'RESYNC',
    });
    await device.send('cmd/ack', { cmdId: commandId, result: 'OK' });
    await vi.waitFor(async () =>
      expect(
        (
          await t.prisma.deviceCommand.findUniqueOrThrow({
            where: { id: commandId },
          })
        ).status,
      ).toBe('ACKNOWLEDGED'),
    );

    // New sessions in the room reach the device without an admin action.
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-15' })
    ).body;
    const course = (
      await http()
        .post('/api/v1/courses')
        .set(as)
        .send({ termId: term.id, code: 'COMP4902', title: 'GP' })
    ).body;
    await http()
      .put(`/api/v1/courses/${course.id}/instructors`)
      .set(as)
      .send({ userIds: [kaya.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: room.id,
        instructorUserId: kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    await http()
      .post(`/api/v1/terms/${term.id}/session-generation`)
      .set(as)
      .expect(200);
    await t.app.get(OutboxRelay).drain();
    const schedule = JSON.parse(
      await device.last('schedule', (body) => body.includes('COMP4902')),
    );
    expect(schedule.roomName).toBe('B-204');
    expect(schedule.sessions).toHaveLength(1);
    expect(schedule.sessions[0].windows).toHaveLength(4);
    await device.close();
  });

  it('clears the retained messages of a decommissioned device and ignores it afterwards', async () => {
    const { as, deviceId } = await setUp();
    await http()
      .post(`/api/v1/devices/${deviceId}/decommission`)
      .set(as)
      .expect(204);

    // A device connecting now finds no retained schedule or config.
    const device = await SimulatedDevice.connect(port, deviceId);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(device.received.filter((m) => m.body !== '')).toEqual([]);

    await device.send('status', { state: 'READY' });
    await device.send('time/req', { seq: 1 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const row = await t.prisma.physicalMaster.findUniqueOrThrow({
      where: { id: deviceId },
    });
    expect(row).toMatchObject({ state: 'DECOMMISSIONED', lastSeenAt: null });
    expect(device.received.some((m) => m.suffix === 'time/res')).toBe(false);
    await device.close();
  });
});
