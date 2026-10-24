import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DeviceCertificateAuthority } from '../src/modules/devices/certificate-authority.js';
import { DeviceTelemetryService } from '../src/modules/devices/index.js';
import {
  PushSender,
  type PushMessage,
} from '../src/modules/notifications/index.js';
import { SecretBox } from '../src/shared/crypto/secret-box.js';
import { bleToken } from '../src/shared/identifiers/window-token.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { deviceKeyAndCsr } from './support/device-simulator.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, type TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));
const utc = (time: string) => `2026-11-09T${time}:00.000Z`;

class RecordingPushSender extends PushSender {
  readonly sent: PushMessage[] = [];

  async send(messages: PushMessage[]) {
    this.sent.push(...messages);
    return {
      invalidTokens: messages
        .filter((m) => m.token.startsWith('dead'))
        .map((m) => m.token),
    };
  }
}

describe('Notifications (e2e, S07)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const push = new RecordingPushSender();
  const http = () => request(t.app.getHttpServer());
  const drain = () => t.app.get(OutboxRelay).drain();

  beforeAll(async () => {
    t = await createTestApp({
      clock,
      overrides: [
        { provide: PushSender, useValue: push },
        {
          provide: DeviceCertificateAuthority,
          useValue: (await DeviceCertificateAuthority.generate()).authority,
        },
      ],
    });
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  it('tells students, instructors and admins what concerns them', async () => {
    clock.set(utc('05:00'));
    const { id: tid } = await fx.institution();
    const user = (roles: ('INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT')[]) =>
      fx.user({ memberships: [{ institutionId: tid, roles }] });
    const [admin, kaya, elif, can] = [
      await user(['INSTITUTION_ADMIN']),
      await user(['INSTRUCTOR']),
      await user(['STUDENT']),
      await user(['STUDENT']),
    ];
    const bearer = async (
      sub: string,
      roles: ('INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT')[],
      did?: string,
    ) => ({
      Authorization: `Bearer ${await t.token({ sub, tid, roles, ...(did && { did }) })}`,
    });
    const as = {
      admin: await bearer(admin.id, ['INSTITUTION_ADMIN']),
      kaya: await bearer(kaya.id, ['INSTRUCTOR']),
      elif: await bearer(elif.id, ['STUDENT'], randomUUID()),
      can: await bearer(can.id, ['STUDENT'], randomUUID()),
    };
    const inbox = async (auth: Record<string, string>) =>
      (await http().get('/api/v1/me/notifications').set(auth).expect(200)).body
        .items as {
        id: string;
        type: string;
        title: string;
        body: string;
        refs: Record<string, string>;
      }[];

    // Two Mondays of COMP4902 in B-204 with Elif and Can enrolled.
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as.admin)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-22' })
        .expect(201)
    ).body;
    const room = (
      await http()
        .post('/api/v1/rooms')
        .set(as.admin)
        .send({ name: 'B-204' })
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
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(as.admin)
      .send({ studentUserIds: [elif.id, can.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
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
      .set(as.admin)
      .expect(200);
    const [today, nextWeek] = await t.prisma.attendanceSession.findMany({
      where: { courseId: course.id },
      orderBy: { startsAt: 'asc' },
    });

    // Elif's phone registers for push; Can reads in English.
    await http()
      .put('/api/v1/me/push-token')
      .set(as.elif)
      .send({ token: 'elif-phone-token-0001', platform: 'ANDROID' })
      .expect(204);
    await http()
      .put('/api/v1/me/push-token')
      .set(as.elif)
      .send({ token: 'dead-token-from-an-old-phone', platform: 'IOS' })
      .expect(204);
    await http()
      .patch('/api/v1/me')
      .set(as.can)
      .send({ locale: 'EN' })
      .expect(200);

    // Elif attends every window, Can none; the session ends.
    clock.set(utc('05:55'));
    await http()
      .post(`/api/v1/sessions/${today.id}/start`)
      .set(as.kaya)
      .send({})
      .expect(200);
    const secret = t.app.get(SecretBox).open(today.identifierSecret);
    for (const [window, at] of [
      [1, '06:02'],
      [2, '06:12'],
      [3, '06:22'],
      [4, '06:32'],
    ] as const) {
      clock.set(utc(at));
      await http()
        .post('/api/v1/me/evidence')
        .set(as.elif)
        .send({
          clientSentAt: utc(at),
          items: [
            {
              eventId: randomUUID(),
              sessionId: today.id,
              source: 'BLE',
              identifier: bleToken(secret, window),
              observedAt: utc(at),
            },
          ],
        })
        .expect(200);
    }
    clock.set(utc('06:40'));
    await http()
      .post(`/api/v1/sessions/${today.id}/end`)
      .set(as.kaya)
      .expect(200);
    await drain(); // evaluation
    await drain(); // notifications of the evaluation

    const elifInbox = await inbox(as.elif);
    expect(elifInbox).toHaveLength(1);
    expect(elifInbox[0]).toMatchObject({
      type: 'RECORD_VERIFIED',
      title: 'Yoklamanız alındı',
      refs: { sessionId: today.id },
    });
    expect(elifInbox[0].body).toMatch(/^COMP4902, 9 Kas.*09:00/);
    const kayaInbox = await inbox(as.kaya);
    expect(kayaInbox[0]).toMatchObject({
      type: 'REVIEW_REQUIRED',
      title: '1 kayıt incelemenizi bekliyor',
    });
    expect(await inbox(as.can)).toEqual([]);

    // Push: content-free, carries the notification ID; the dead token is removed.
    expect(push.sent.find((m) => m.token === 'elif-phone-token-0001')).toEqual({
      token: 'elif-phone-token-0001',
      platform: 'ANDROID',
      notificationId: elifInbox[0].id,
      title: 'PRUVISION',
      body: 'Yeni bir bildiriminiz var.',
    });
    expect(
      await t.prisma.pushToken.findMany({ where: { userId: elif.id } }),
    ).toEqual([expect.objectContaining({ token: 'elif-phone-token-0001' })]);

    // The instructor approves Can's record; Can is told in English.
    const canRecord = await t.prisma.attendanceRecord.findFirstOrThrow({
      where: { sessionId: today.id, studentUserId: can.id },
    });
    await http()
      .post(`/api/v1/records/${canRecord.id}/reviews`)
      .set(as.kaya)
      .send({ decision: 'APPROVED', reason: 'Seen in class' })
      .expect(200);
    await drain();
    expect((await inbox(as.can))[0]).toMatchObject({
      type: 'REVIEW_DECIDED',
      title: 'Attendance approved',
      body: expect.stringMatching(
        /^COMP4902, 9 Nov.*09:00\. Reason: Seen in class$/,
      ),
    });

    // Next week's lecture is cancelled: both students hear about it.
    await http()
      .post(`/api/v1/sessions/${nextWeek.id}/cancel`)
      .set(as.kaya)
      .send({ reason: 'Public holiday' })
      .expect(200);
    await drain();
    expect((await inbox(as.elif))[0]).toMatchObject({
      type: 'SESSION_CANCELLED',
      title: 'COMP4902 iptal edildi',
    });
    expect((await inbox(as.can))[0]).toMatchObject({
      type: 'SESSION_CANCELLED',
      title: 'COMP4902 is cancelled',
    });

    // A Physical Master in B-204 enters Safe Hold: the admin is told.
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
    const device = (
      await http()
        .post('/api/v1/devices/claims')
        .set(as.admin)
        .send({ serialNumber, pairingCode: 'K7Q2M9XD', roomId: room.id })
        .expect(201)
    ).body;
    await t.app
      .get(DeviceTelemetryService)
      .handleStatus(device.id, { state: 'SAFE_HOLD' });
    await drain();
    expect((await inbox(as.admin))[0]).toMatchObject({
      type: 'DEVICE_ALERT',
      title: 'B-204 Safe Hold durumunda',
      refs: { deviceId: device.id },
    });

    // Reading.
    const unread = () =>
      http()
        .get('/api/v1/me/notifications/unread-count')
        .set(as.elif)
        .expect(200)
        .then((r) => r.body.unread);
    expect(await unread()).toBe(2);
    const latest = (await inbox(as.elif))[0];
    await http()
      .post(`/api/v1/me/notifications/${latest.id}/read`)
      .set(as.elif)
      .expect(204);
    expect(await unread()).toBe(1);
    await http()
      .post(`/api/v1/me/notifications/${latest.id}/read`)
      .set(as.kaya)
      .expect(404);
    await http()
      .post('/api/v1/me/notifications/read-all')
      .set(as.elif)
      .expect(204);
    expect(await unread()).toBe(0);
  });
});
