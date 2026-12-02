import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { SecretBox } from '../src/shared/crypto/secret-box.js';
import { bleToken } from '../src/shared/identifiers/window-token.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';
import { RecordingDeviceChannel } from './support/device-simulator.js';
import { DeviceChannel } from '../src/modules/devices/device-channel.js';
import { TestClock } from './support/test-clock.js';

// Monday 9 Nov 2026. COMP4902 runs 09:00–09:40 Istanbul = 06:00–06:40 UTC;
// with the default policy the windows are W1 06:00, W2 06:10, W3 06:20, W4 06:30 (3 of 4 required).
const channel = new RecordingDeviceChannel();
const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));
const utc = (time: string) => `2026-11-09T${time}:00.000Z`;

type Item = {
  sessionId: string;
  source?: string;
  identifier?: string;
  token?: string;
  observedAt: string;
  eventId?: string;
};

describe('Attendance API (e2e, UC-03–UC-05, UC-09, SCN-01–SCN-05)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());
  const drain = () => t.app.get(OutboxRelay).drain();

  beforeAll(async () => {
    t = await createTestApp({
      clock,
      overrides: [{ provide: DeviceChannel, useValue: channel }],
    });
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  async function scenario() {
    clock.set(utc('05:00'));
    const institution = await fx.institution();
    const tid = institution.id;
    const user = (roles: ('INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT')[]) =>
      fx.user({ memberships: [{ institutionId: tid, roles }] });
    const people = {
      admin: await user(['INSTITUTION_ADMIN']),
      kaya: await user(['INSTRUCTOR']),
      aydin: await user(['INSTRUCTOR']),
      elif: await user(['STUDENT']),
      can: await user(['STUDENT']),
      mert: await user(['STUDENT']),
      zeynep: await user(['STUDENT']),
    };
    const bearer = async (
      sub: string,
      roles: ('INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT')[],
      did?: string,
    ) => ({
      Authorization: `Bearer ${await t.token({ sub, tid, roles, ...(did && { did }) })}`,
    });
    const as = {
      admin: await bearer(people.admin.id, ['INSTITUTION_ADMIN']),
      kaya: await bearer(people.kaya.id, ['INSTRUCTOR']),
      aydin: await bearer(people.aydin.id, ['INSTRUCTOR']),
      elif: await bearer(people.elif.id, ['STUDENT'], randomUUID()),
      can: await bearer(people.can.id, ['STUDENT'], randomUUID()),
      mert: await bearer(people.mert.id, ['STUDENT'], randomUUID()),
      zeynep: await bearer(people.zeynep.id, ['STUDENT'], randomUUID()),
      elifOnWeb: await bearer(people.elif.id, ['STUDENT']),
    };

    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as.admin)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-10' })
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
      .send({ userIds: [people.kaya.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(as.admin)
      .send({ studentUserIds: [people.elif.id, people.can.id, people.mert.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: room.id,
        instructorUserId: people.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    await http()
      .post(`/api/v1/terms/${term.id}/session-generation`)
      .set(as.admin)
      .expect(200);
    const sessionId = (
      await t.prisma.attendanceSession.findFirstOrThrow({
        where: { courseId: course.id },
      })
    ).id;

    const secret = async () =>
      t.app.get(SecretBox).open(
        (
          await t.prisma.attendanceSession.findUniqueOrThrow({
            where: { id: sessionId },
          })
        ).identifierSecret,
      );
    const ble = async (window: number) => bleToken(await secret(), window);
    const submit = (
      auth: Record<string, string>,
      items: Item[],
      clientSentAt = clock.now().toISOString(),
    ) =>
      http()
        .post('/api/v1/me/evidence')
        .set(auth)
        .send({
          clientSentAt,
          items: items.map((i) => ({
            eventId: i.eventId ?? randomUUID(),
            source: 'BLE',
            ...i,
          })),
        })
        .expect(200)
        .then(
          (res) =>
            res.body.results as {
              status: string;
              reason?: string;
              windowIndex?: number;
              recordStatus?: string;
            }[],
        );
    const command = (action: string, at: string) => {
      clock.set(utc(at));
      return http()
        .post(`/api/v1/sessions/${sessionId}/${action}`)
        .set(as.kaya)
        .send({})
        .expect(200);
    };
    const records = async () => {
      const res = await http()
        .get(`/api/v1/sessions/${sessionId}/records`)
        .set(as.kaya)
        .expect(200);
      return new Map(
        res.body.map((r: { studentUserId: string }) => [r.studentUserId, r]),
      ) as Map<string, Record<string, unknown>>;
    };
    return {
      tid,
      room,
      people,
      as,
      course,
      sessionId,
      ble,
      submit,
      command,
      records,
    };
  }

  it('verifies a full presence and sends incomplete ones to review (SCN-01, SCN-02, Fig. 8)', async () => {
    const {
      tid,
      room,
      people,
      as,
      sessionId,
      ble,
      submit,
      command,
      records,
      course,
    } = await scenario();
    // A Physical Master in the room shows the live counter.
    const device = await t.prisma.physicalMaster.create({
      data: {
        institutionId: tid,
        roomId: room.id,
        serialNumber: `PM-LIVE-${randomUUID().slice(0, 8)}`,
        state: 'BROADCASTING',
      },
    });
    await command('start', '05:55');
    await drain();
    expect([...(await records()).values()].map((r) => r.status)).toEqual([
      'PENDING',
      'PENDING',
      'PENDING',
    ]);

    for (const [window, at] of [
      [1, '06:02'],
      [2, '06:12'],
      [3, '06:22'],
      [4, '06:32'],
    ] as const) {
      clock.set(utc(at));
      const results = await submit(as.elif, [
        { sessionId, identifier: await ble(window), observedAt: utc(at) },
      ]);
      expect(results[0]).toMatchObject({
        status: 'ACCEPTED',
        windowIndex: window,
        recordStatus: 'PENDING',
      });
      if (window === 1) {
        await submit(as.can, [
          { sessionId, identifier: await ble(1), observedAt: utc(at) },
        ]);
        await drain();
        expect(
          channel.live.filter((l) => l.deviceId === device.id).at(-1),
        ).toEqual({
          deviceId: device.id,
          count: { sessionId, windowIndex: 1, present: 2, enrolled: 3 },
        });
      }
    }
    await command('end', '06:40');
    await drain();

    const after = await records();
    expect(after.get(people.elif.id)).toMatchObject({
      status: 'VERIFIED',
      validWindows: [1, 2, 3, 4],
      validWindowCount: 4,
    });
    expect(after.get(people.can.id)).toMatchObject({
      status: 'REVIEW_REQUIRED',
      validWindows: [1],
    });
    // NFR-R1: no evidence at all is still not "absent".
    expect(after.get(people.mert.id)).toMatchObject({
      status: 'REVIEW_REQUIRED',
      validWindows: [],
    });

    const queue = await http()
      .get('/api/v1/review-queue')
      .set(as.kaya)
      .expect(200);
    expect(
      queue.body.items
        .map((r: { studentUserId: string }) => r.studentUserId)
        .sort(),
    ).toEqual([people.can.id, people.mert.id].sort());
    const canRecord = queue.body.items.find(
      (r: { studentUserId: string }) => r.studentUserId === people.can.id,
    );
    expect(canRecord).toMatchObject({
      courseCode: 'COMP4902',
      sessionStartsAt: utc('06:00'),
    });

    const missingReason = await http()
      .post(`/api/v1/records/${canRecord.recordId}/reviews`)
      .set(as.kaya)
      .send({ decision: 'APPROVED' })
      .expect(400);
    expect(missingReason.body.code).toBe('VALIDATION_FAILED');
    const reason = 'Present, phone battery empty - confirmed in class';
    const approved = await http()
      .post(`/api/v1/records/${canRecord.recordId}/reviews`)
      .set(as.kaya)
      .set('If-Match', `"${canRecord.version}"`)
      .send({ decision: 'APPROVED', reason })
      .expect(200);
    expect(approved.body).toMatchObject({
      status: 'MANUALLY_APPROVED',
      reviews: [{ decision: 'APPROVED', reason }],
    });
    const again = await http()
      .post(`/api/v1/records/${canRecord.recordId}/reviews`)
      .set(as.kaya)
      .send({ decision: 'REJECTED', reason: 'Changed my mind' })
      .expect(409);
    expect(again.body.code).toBe('RECORD_NOT_REVIEWABLE');
    expect(
      await t.prisma.auditEntry.count({
        where: { entityId: canRecord.recordId, action: 'ATTENDANCE_REVIEWED' },
      }),
    ).toBe(1);

    // UC-05: the students' own view.
    const elifCourses = await http()
      .get('/api/v1/me/attendance')
      .set(as.elif)
      .expect(200);
    expect(elifCourses.body).toEqual([
      expect.objectContaining({
        courseId: course.id,
        courseCode: 'COMP4902',
        counts: { VERIFIED: 1 },
        attendanceRatio: 1,
      }),
    ]);
    const canRecords = await http()
      .get('/api/v1/me/attendance/records')
      .set(as.can)
      .expect(200);
    const canDetail = await http()
      .get(`/api/v1/me/attendance/records/${canRecords.body.items[0].recordId}`)
      .set(as.can)
      .expect(200);
    expect(canDetail.body).toMatchObject({
      status: 'MANUALLY_APPROVED',
      evidence: [
        { windowIndex: 1, source: 'PHYSICAL_MASTER', status: 'VALID' },
      ],
      reviews: [{ reason }],
    });
    await http()
      .get(`/api/v1/me/attendance/records/${canRecord.recordId}`)
      .set(as.elif)
      .expect(404);
    await http()
      .get(`/api/v1/records/${canRecord.recordId}`)
      .set(as.elif)
      .expect(403);
  });

  it('accepts offline evidence after the session and re-evaluates (SCN-03, NFR-R2, Fig. 11)', async () => {
    const { people, as, sessionId, ble, submit, command, records } =
      await scenario();

    const early = await submit(as.elif, [
      { sessionId, identifier: await ble(1), observedAt: utc('05:00') },
    ]);
    expect(early[0]).toMatchObject({
      status: 'REJECTED',
      reason: 'SESSION_NOT_ACTIVE',
    });

    await command('start', '05:55');
    clock.set(utc('06:05'));
    const online = {
      sessionId,
      identifier: await ble(1),
      observedAt: utc('06:05'),
      eventId: randomUUID(),
    };
    expect((await submit(as.elif, [online]))[0].status).toBe('ACCEPTED');

    const checks = await submit(as.zeynep, [
      { sessionId, identifier: await ble(1), observedAt: utc('06:05') },
    ]);
    const unbound = await submit(as.elifOnWeb, [
      { sessionId, identifier: await ble(1), observedAt: utc('06:05') },
    ]);
    const forged = await submit(as.elif, [
      { sessionId, identifier: 'ab'.repeat(16), observedAt: utc('06:05') },
    ]);
    expect([checks[0].reason, unbound[0].reason, forged[0].reason]).toEqual([
      'NOT_ENROLLED',
      'DEVICE_NOT_BOUND',
      'IDENTIFIER_INVALID',
    ]);

    await command('end', '06:40');
    await drain();
    expect((await records()).get(people.elif.id)).toMatchObject({
      status: 'REVIEW_REQUIRED',
      validWindows: [1],
    });

    // Back online at 06:50. The phone clock is 3 minutes behind; it observed W2 and W3
    // at (phone time) 06:12 and 06:23, and the W1 item was already sent before.
    clock.set(utc('06:50'));
    const synced = await submit(
      as.elif,
      [
        online,
        { sessionId, identifier: await ble(2), observedAt: utc('06:12') },
        { sessionId, identifier: await ble(3), observedAt: utc('06:23') },
        { sessionId, identifier: await ble(4), observedAt: utc('05:20') },
      ],
      utc('06:47'),
    );
    expect(synced.map((r) => [r.status, r.reason ?? null])).toEqual([
      ['DUPLICATE', null],
      ['ACCEPTED', null],
      ['ACCEPTED', null],
      ['EXCLUDED', 'OUTSIDE_WINDOW'],
    ]);
    expect(synced[2].recordStatus).toBe('VERIFIED');
    expect((await records()).get(people.elif.id)).toMatchObject({
      status: 'VERIFIED',
      validWindows: [1, 2, 3],
    });
    expect(
      await t.prisma.attendanceEvidence.count({
        where: { studentUserId: people.elif.id },
      }),
    ).toBe(4);
  });

  it('counts one QR code per window while additional evidence is enabled (SCN-05, UC-04)', async () => {
    const { as, sessionId, submit, command } = await scenario();
    await http()
      .patch(`/api/v1/sessions/${sessionId}`)
      .set(as.kaya)
      .send({ additionalEvidenceEnabled: true })
      .expect(200);
    await command('start', '05:55');

    clock.set(utc('06:12'));
    const qr = await http()
      .get(`/api/v1/sessions/${sessionId}/qr`)
      .set(as.kaya)
      .expect(200);
    expect(qr.body).toMatchObject({ windowIndex: 2, expiresAt: utc('06:20') });

    const scan = (eventId = randomUUID()) =>
      submit(as.mert, [
        {
          sessionId,
          source: 'QR_CODE',
          token: qr.body.payload,
          observedAt: clock.now().toISOString(),
          eventId,
        },
      ]);
    expect((await scan())[0]).toMatchObject({
      status: 'ACCEPTED',
      windowIndex: 2,
    });
    expect((await scan())[0]).toMatchObject({
      status: 'REJECTED',
      reason: 'ADDITIONAL_EVIDENCE_ALREADY_USED',
    });
    clock.set(utc('06:30'));
    expect((await scan())[0]).toMatchObject({
      status: 'REJECTED',
      reason: 'WINDOW_CLOSED',
    });

    const live = await http()
      .get(`/api/v1/sessions/${sessionId}/live`)
      .set(as.kaya)
      .expect(200);
    expect(live.body).toMatchObject({ enrolled: 3, records: { PENDING: 1 } });
    expect(
      live.body.windows.map(
        (w: { studentsWithEvidence: number }) => w.studentsWithEvidence,
      ),
    ).toEqual([0, 1, 0, 0]);
  });

  it('counts only held windows after an early end and decides in bulk (UC-07, UC-09 3b)', async () => {
    const { people, as, sessionId, ble, submit, command, records, tid } =
      await scenario();
    await command('start', '05:55');
    clock.set(utc('06:05'));
    await submit(as.elif, [
      { sessionId, identifier: await ble(1), observedAt: utc('06:05') },
    ]);
    await submit(as.can, [
      { sessionId, identifier: await ble(1), observedAt: utc('06:05') },
    ]);
    clock.set(utc('06:12'));
    await submit(as.elif, [
      { sessionId, identifier: await ble(2), observedAt: utc('06:12') },
    ]);
    await command('end', '06:15');
    await drain();

    // Two windows were held, so two valid windows are enough.
    const after = await records();
    expect(after.get(people.elif.id)?.status).toBe('VERIFIED');
    expect(after.get(people.can.id)?.status).toBe('REVIEW_REQUIRED');
    const ids = [people.can.id, people.mert.id, people.elif.id].map(
      (id) => after.get(id)!.recordId as string,
    );

    const forbidden = await http()
      .post('/api/v1/reviews/bulk')
      .set(as.aydin)
      .send({ recordIds: ids, decision: 'REJECTED', reason: 'Not in class' })
      .expect(200);
    expect(
      forbidden.body.results.map((r: { outcome: string }) => r.outcome),
    ).toEqual(['FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN']);

    const bulk = await http()
      .post('/api/v1/reviews/bulk')
      .set(as.kaya)
      .send({
        recordIds: [...ids, randomUUID()],
        decision: 'REJECTED',
        reason: 'Not in class',
      })
      .expect(200);
    expect(
      bulk.body.results.map((r: { outcome: string }) => r.outcome),
    ).toEqual(['DECIDED', 'DECIDED', 'NOT_REVIEWABLE', 'NOT_FOUND']);
    expect((await records()).get(people.mert.id)?.status).toBe('REJECTED');

    const other = await scenario();
    await http()
      .get(`/api/v1/sessions/${sessionId}/records`)
      .set(other.as.admin)
      .expect(404);
    await http()
      .get(`/api/v1/records/${ids[0]}`)
      .set(other.as.kaya)
      .expect(404);
    // Every event (evaluation, reviews) is delivered without errors.
    await drain();
    expect(
      await t.prisma.outboxEvent.count({
        where: { institutionId: tid, publishedAt: null },
      }),
    ).toBe(0);
  });

  it('lets the instructor mark students by hand during and after the lecture (I09)', async () => {
    const { people, as, sessionId, ble, submit, command, records, tid } =
      await scenario();
    await command('start', '05:55');
    await drain();
    const mark = (
      recordId: string,
      present: boolean,
      auth = as.kaya,
      reason = present ? 'Present, phone battery empty' : 'Left after the break',
    ) =>
      http()
        .post(`/api/v1/records/${recordId}/marks`)
        .set(auth)
        .send({ present, reason });
    let now = await records();
    const elif = now.get(people.elif.id)!.recordId as string;
    const can = now.get(people.can.id)!.recordId as string;
    const mert = now.get(people.mert.id)!.recordId as string;

    // In class, before any evidence: Can has no phone, Mert is not there.
    expect((await mark(can, true).expect(200)).body).toMatchObject({
      status: 'MANUALLY_APPROVED',
      reviews: [{ decision: 'APPROVED', reason: 'Present, phone battery empty' }],
    });
    await mark(mert, false).expect(200);
    await mark(mert, true, as.aydin).expect(403);

    // Elif's phone checks in every window, but she left early.
    for (const [w, at] of [
      [1, '06:05'],
      [2, '06:12'],
      [3, '06:22'],
    ] as const) {
      clock.set(utc(at));
      await submit(as.elif, [
        { sessionId, identifier: await ble(w), observedAt: utc(at) },
      ]);
    }
    await command('end', '06:40');
    await drain();
    now = await records();
    expect(now.get(people.elif.id)?.status).toBe('VERIFIED');
    expect(now.get(people.can.id)?.status).toBe('MANUALLY_APPROVED');
    expect(now.get(people.mert.id)?.status).toBe('REJECTED');

    await mark(elif, false).expect(200);
    expect((await mark(elif, false).expect(409)).body.code).toBe(
      'RECORD_ALREADY_MARKED',
    );
    // Late evidence does not overturn the instructor.
    clock.set(utc('06:45'));
    await submit(as.mert, [
      { sessionId, identifier: await ble(4), observedAt: utc('06:31') },
    ]);
    await drain();
    now = await records();
    expect(now.get(people.elif.id)?.status).toBe('REJECTED');
    expect(now.get(people.mert.id)?.status).toBe('REJECTED');

    // A stale version is refused; every change is audited.
    const stale = now.get(people.can.id)!.version as number;
    await http()
      .post(`/api/v1/records/${can}/marks`)
      .set(as.kaya)
      .set('If-Match', `"${stale - 1}"`)
      .send({ present: false, reason: 'Wrong student' })
      .expect(412);
    expect(
      await t.prisma.auditEntry.count({
        where: { institutionId: tid, action: 'ATTENDANCE_MARKED' },
      }),
    ).toBe(3);
  });
});
