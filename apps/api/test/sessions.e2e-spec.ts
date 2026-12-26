import request from 'supertest';
import { SecretBox } from '../src/shared/crypto/secret-box.js';
import { bleToken } from '../src/shared/identifiers/window-token.js';
import { SessionClock } from '../src/modules/scheduling/sessions/session-clock.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

// Monday 9 Nov 2026, 08:00 in Istanbul (UTC+3).
const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));

describe('Timetable and sessions API (e2e, UC-02, UC-06, UC-07, UC-12)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  beforeAll(async () => {
    t = await createTestApp({ clock });
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  /** An institution with one term, two rooms and COMP4902 taught by Dr. Kaya to Elif. */
  async function setUp() {
    clock.set('2026-11-09T05:00:00Z');
    const institution = await fx.institution();
    const tid = institution.id;
    const users = {
      admin: await fx.user({
        memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
      }),
      kaya: await fx.user({
        memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
        fullName: 'Dr. Kaya',
      }),
      aydin: await fx.user({
        memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
      }),
      elif: await fx.user({
        memberships: [{ institutionId: tid, roles: ['STUDENT'] }],
      }),
      zeynep: await fx.user({
        memberships: [{ institutionId: tid, roles: ['STUDENT'] }],
      }),
    };
    const auth = async (
      userId: string,
      roles: ('INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT')[],
    ) => ({
      Authorization: `Bearer ${await t.token({ sub: userId, tid, roles })}`,
    });
    const as = {
      admin: await auth(users.admin.id, ['INSTITUTION_ADMIN']),
      kaya: await auth(users.kaya.id, ['INSTRUCTOR']),
      aydin: await auth(users.aydin.id, ['INSTRUCTOR']),
      elif: await auth(users.elif.id, ['STUDENT']),
      zeynep: await auth(users.zeynep.id, ['STUDENT']),
    };

    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as.admin)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-22' })
        .expect(201)
    ).body;
    await http()
      .post(`/api/v1/terms/${term.id}/calendar-exceptions`)
      .set(as.admin)
      .send({ date: '2026-11-16', reason: 'Holiday' })
      .expect(201);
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
      .send({ userIds: [users.kaya.id, users.aydin.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(as.admin)
      .send({ studentUserIds: [users.elif.id] })
      .expect(200);
    return { tid, term, roomB204, roomA110, course, users, as };
  }

  it('rejects overlapping slots in the same room or for the same instructor (UC-12 3a)', async () => {
    const { term, roomB204, roomA110, course, users, as } = await setUp();
    const slots = `/api/v1/courses/${course.id}/timetable-slots`;
    await http()
      .post(slots)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    const other = (
      await http()
        .post('/api/v1/courses')
        .set(as.admin)
        .send({ termId: term.id, code: 'MATH1101', title: 'Calculus' })
        .expect(201)
    ).body;
    await http()
      .put(`/api/v1/courses/${other.id}/instructors`)
      .set(as.admin)
      .send({ userIds: [users.kaya.id, users.aydin.id] });

    const sameRoom = await http()
      .post(`/api/v1/courses/${other.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:20',
        endTime: '10:00',
        roomId: roomB204.id,
        instructorUserId: users.aydin.id,
        masterType: 'PHYSICAL',
      })
      .expect(409);
    expect(sameRoom.body).toMatchObject({
      code: 'SCHEDULE_CONFLICT',
      details: { conflicts: [{ courseCode: 'COMP4902', reason: 'ROOM' }] },
    });

    const sameInstructor = await http()
      .post(`/api/v1/courses/${other.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:39',
        endTime: '10:30',
        roomId: roomA110.id,
        instructorUserId: users.kaya.id,
        masterType: 'MOBILE',
      })
      .expect(409);
    expect(sameInstructor.body.details.conflicts[0].reason).toBe('INSTRUCTOR');

    // Back-to-back is fine.
    await http()
      .post(`/api/v1/courses/${other.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:40',
        endTime: '10:30',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);

    // W04: the room's week across courses.
    const week = (
      await http()
        .get(`/api/v1/rooms/${roomB204.id}/timetable`)
        .query({ termId: term.id })
        .set(as.admin)
        .expect(200)
    ).body;
    expect(
      week.map((s: { courseCode: string; startTime: string }) => [
        s.courseCode,
        s.startTime,
      ]),
    ).toEqual([
      ['COMP4902', '09:00'],
      ['MATH1101', '09:40'],
    ]);

    const notAssigned = await http()
      .post(slots)
      .set(as.admin)
      .send({
        dayOfWeek: 2,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: users.elif.id,
        masterType: 'PHYSICAL',
      })
      .expect(422);
    expect(notAssigned.body.code).toBe('INSTRUCTOR_NOT_ASSIGNED');
  });

  it('creates a lecture already in progress when it can still hold every window', async () => {
    const { course, roomB204, users, as } = await setUp();
    const slot = (start: string, end: string) =>
      http()
        .post(`/api/v1/courses/${course.id}/timetable-slots`)
        .set(as.admin)
        .send({
          dayOfWeek: 1,
          startTime: start,
          endTime: end,
          roomId: roomB204.id,
          instructorUserId: users.kaya.id,
          masterType: 'PHYSICAL',
        });

    // 08:10 Istanbul: a 08:00–08:30 lecture has 20 minutes left for 4 windows.
    clock.set('2026-11-09T05:10:00Z');
    const running = await slot('08:00', '08:30').expect(201);
    expect(running.body.nextSessionAt).toBe('2026-11-09T05:00:00.000Z');

    // 08:43: a 08:40–08:46 lecture has 3 minutes left, too few for 4 windows;
    // the next Monday (16 Nov) is a holiday, so the term has none left.
    clock.set('2026-11-09T05:43:00Z');
    const late = await slot('08:40', '08:46').expect(201);
    expect(late.body.nextSessionAt).toBeNull();

    const today = await t.prisma.attendanceSession.findMany({
      where: {
        courseId: course.id,
        startsAt: { lt: new Date('2026-11-10T00:00:00Z') },
      },
      select: { startsAt: true, state: true },
    });
    expect(today).toEqual([
      { startsAt: new Date('2026-11-09T05:00:00Z'), state: 'SCHEDULED' },
    ]);
  });

  it('keeps one lecture per slot and day when the slot moves during or after it', async () => {
    const { course, roomB204, roomA110, users, as } = await setUp();
    const created = await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    const slotPath = `/api/v1/courses/${course.id}/timetable-slots/${created.body.id}`;
    const onMonday = () =>
      t.prisma.attendanceSession.findMany({
        where: {
          courseId: course.id,
          startsAt: { lt: new Date('2026-11-10T00:00:00Z') },
        },
        select: { id: true, startsAt: true, state: true, roomId: true },
      });
    const [monday] = await onMonday();
    clock.set('2026-11-09T05:02:00Z');
    await http()
      .post(`/api/v1/sessions/${monday.id}/start`)
      .set(as.kaya)
      .send({})
      .expect(200);

    // 08:30, during the lecture: a new time and room. The running lecture moves
    // to the room, no second lecture is created at the new time.
    clock.set('2026-11-09T05:30:00Z');
    await http()
      .patch(slotPath)
      .set(as.admin)
      .send({ startTime: '08:45', endTime: '09:35', roomId: roomA110.id })
      .expect(200);
    expect(await onMonday()).toEqual([
      {
        id: monday.id,
        startsAt: new Date('2026-11-09T05:00:00Z'),
        state: 'ACTIVE',
        roomId: roomA110.id,
      },
    ]);

    // After it ended, moving the slot to later that day adds nothing either.
    await http()
      .post(`/api/v1/sessions/${monday.id}/end`)
      .set(as.kaya)
      .send({})
      .expect(200);
    await http()
      .patch(slotPath)
      .set(as.admin)
      .send({ startTime: '11:00', endTime: '11:50' })
      .expect(200);
    expect((await onMonday()).map((s) => s.state)).toEqual(['ENDED']);
  });

  it('removes the lectures of a day without classes and brings them back (UC-12)', async () => {
    const { tid, term, roomB204, course, users, as } = await setUp();
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    const starts = async () =>
      (
        await t.prisma.attendanceSession.findMany({
          where: { courseId: course.id },
          orderBy: { startsAt: 'asc' },
        })
      ).map((s) => s.startsAt.toISOString());
    // 16 Nov is a holiday from the set-up: only today's lecture exists.
    expect(await starts()).toEqual(['2026-11-09T06:00:00.000Z']);

    const exceptions = `/api/v1/terms/${term.id}/calendar-exceptions`;
    await t.app.get(OutboxRelay).drain();
    await http()
      .post(exceptions)
      .set(as.admin)
      .send({ date: '2026-11-09', reason: 'Snow' })
      .expect(201);
    expect(await starts()).toEqual([]);
    // The room's Physical Master is told (its schedule is published again).
    expect(
      await t.prisma.outboxEvent.count({
        where: { institutionId: tid, publishedAt: null },
      }),
    ).toBeGreaterThan(0);

    await http().delete(`${exceptions}/2026-11-09`).set(as.admin).expect(204);
    await http().delete(`${exceptions}/2026-11-16`).set(as.admin).expect(204);
    expect(await starts()).toEqual([
      '2026-11-09T06:00:00.000Z',
      '2026-11-16T06:00:00.000Z',
    ]);

    // A lecture that already started stays when its day is closed afterwards.
    clock.set('2026-11-09T06:00:30Z');
    await t.app.get(SessionClock).tick();
    await http()
      .post(exceptions)
      .set(as.admin)
      .send({ date: '2026-11-09', reason: 'Snow' })
      .expect(201);
    expect(await starts()).toEqual([
      '2026-11-09T06:00:00.000Z',
      '2026-11-16T06:00:00.000Z',
    ]);
    clock.set('2026-11-09T05:00:00Z');
  });

  it('creates sessions when dryRun is false, and only reports when it is true', async () => {
    const { term, roomB204, course, users, as } = await setUp();
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    await t.prisma.attendanceSession.deleteMany({
      where: { courseId: course.id },
    });
    const generate = `/api/v1/terms/${term.id}/session-generation`;
    const dry = await http()
      .post(`${generate}?dryRun=true`)
      .set(as.admin)
      .expect(200);
    expect(dry.body).toMatchObject({ dryRun: true, created: 0 });
    expect(
      await t.prisma.attendanceSession.count({ where: { courseId: course.id } }),
    ).toBe(0);
    const real = await http()
      .post(`${generate}?dryRun=false`)
      .set(as.admin)
      .expect(200);
    expect(real.body).toMatchObject({ dryRun: false, created: 1 });
    await http()
      .post(`${generate}?dryRun=maybe`)
      .set(as.admin)
      .expect(400);
  });

  it('generates the term sessions once, skipping holidays (UC-12 step 4)', async () => {
    const { tid, term, roomB204, roomA110, course, users, as } = await setUp();
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 3,
        startTime: '13:00',
        endTime: '13:40',
        roomId: roomA110.id,
        instructorUserId: users.kaya.id,
        masterType: 'MOBILE',
      })
      .expect(201);
    const generate = `/api/v1/terms/${term.id}/session-generation`;

    // Adding a slot creates its sessions at once; generation finds nothing missing.
    const dry = await http()
      .post(`${generate}?dryRun=true`)
      .set(as.admin)
      .expect(200);
    expect(dry.body).toMatchObject({
      dryRun: true,
      planned: 3,
      created: 0,
      alreadyExisting: 3,
      skippedHolidays: 1,
      skippedPast: 0,
    });
    await t.prisma.attendanceSession.deleteMany({
      where: {
        courseId: course.id,
        startsAt: new Date('2026-11-18T10:00:00Z'),
      },
    });
    const first = await http().post(generate).set(as.admin).expect(200);
    expect(first.body).toMatchObject({ created: 1, alreadyExisting: 2 });
    const again = await http().post(generate).set(as.admin).expect(200);
    expect(again.body).toMatchObject({ created: 0, alreadyExisting: 3 });

    const range = 'from=2026-11-09T00:00:00Z&to=2026-11-23T00:00:00Z';
    const kaya = await http()
      .get(`/api/v1/me/schedule?${range}`)
      .set(as.kaya)
      .expect(200);
    expect(kaya.body.map((s: { startsAt: string }) => s.startsAt)).toEqual([
      '2026-11-09T06:00:00.000Z',
      '2026-11-11T10:00:00.000Z',
      '2026-11-18T10:00:00.000Z',
    ]);
    expect(kaya.body[0]).toMatchObject({
      courseCode: 'COMP4902',
      roomName: 'B-204',
      instructorUserId: users.kaya.id,
      instructorName: 'Dr. Kaya',
      enrolledCount: 1,
      state: 'SCHEDULED',
      windows: [],
      policy: null,
    });
    const elif = (
      await http().get(`/api/v1/me/schedule?${range}`).set(as.elif).expect(200)
    ).body as { instructorName: string | null; enrolledCount: number }[];
    expect(elif).toHaveLength(3);
    for (const s of elif) {
      expect(s).toMatchObject({ instructorName: 'Dr. Kaya', enrolledCount: 1 });
    }
    expect(
      (
        await http()
          .get(`/api/v1/me/schedule?${range}`)
          .set(as.zeynep)
          .expect(200)
      ).body,
    ).toHaveLength(0);
    // A person who teaches and studies asks for one side (the app's mode).
    await t.prisma.membership.updateMany({
      where: { userId: users.elif.id },
      data: { roles: ['STUDENT', 'INSTRUCTOR'] },
    });
    const both = {
      Authorization: `Bearer ${await t.token({ sub: users.elif.id, tid, roles: ['STUDENT', 'INSTRUCTOR'] })}`,
    };
    for (const [side, count] of [
      ['STUDENT', 3],
      ['INSTRUCTOR', 0],
    ] as const) {
      expect(
        (
          await http()
            .get(`/api/v1/me/schedule?${range}&as=${side}`)
            .set(both)
            .expect(200)
        ).body,
      ).toHaveLength(count);
    }
    await t.prisma.membership.updateMany({
      where: { userId: users.elif.id },
      data: { roles: ['STUDENT'] },
    });
    expect(
      (
        await http()
          .get(`/api/v1/me/schedule?${range}&as=INSTRUCTOR`)
          .set(as.elif)
          .expect(200)
      ).body,
    ).toHaveLength(0);
    const tooLong = await http()
      .get('/api/v1/sessions?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z')
      .set(as.admin)
      .expect(422);
    expect(tooLong.body.code).toBe('RANGE_INVALID');

    // The identifier secret is stored encrypted (iv + tag + 32 bytes).
    const row = await t.prisma.attendanceSession.findFirstOrThrow({
      where: { courseId: course.id },
    });
    expect(row.identifierSecret.length).toBe(12 + 16 + 32);

    // Moving a slot moves its upcoming sessions; deleting it removes them.
    const slots = (
      await http()
        .get(`/api/v1/courses/${course.id}/timetable-slots`)
        .set(as.admin)
        .expect(200)
    ).body as { id: string; dayOfWeek: number }[];
    const monday = slots.find((sl) => sl.dayOfWeek === 1)!;
    const wednesday = slots.find((sl) => sl.dayOfWeek === 3)!;
    await http()
      .patch(`/api/v1/courses/${course.id}/timetable-slots/${monday.id}`)
      .set(as.admin)
      .send({ startTime: '10:00', endTime: '10:40' })
      .expect(200);
    await http()
      .delete(`/api/v1/courses/${course.id}/timetable-slots/${wednesday.id}`)
      .set(as.admin)
      .expect(204);
    const after = await http()
      .get(`/api/v1/me/schedule?${range}`)
      .set(as.kaya)
      .expect(200);
    expect(after.body.map((s: { startsAt: string }) => s.startsAt)).toEqual([
      '2026-11-09T07:00:00.000Z',
    ]);
    const events = await t.prisma.outboxEvent.findMany({
      where: {
        type: 'scheduling.SessionsGenerated',
        payload: { path: ['termId'], equals: term.id },
      },
    });
    expect(events.length).toBeGreaterThanOrEqual(3);

    // 4 windows need at least 4 minutes.
    const short = await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 5,
        startTime: '09:00',
        endTime: '09:02',
        roomId: roomB204.id,
        instructorUserId: users.kaya.id,
        masterType: 'PHYSICAL',
      })
      .expect(422);
    expect(short.body).toMatchObject({
      code: 'SLOT_TOO_SHORT',
      details: { minimumMinutes: 4 },
    });
  });

  async function generated() {
    const data = await setUp();
    const { course, term, roomB204, roomA110, users, as } = data;
    for (const slot of [
      {
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: roomB204.id,
        masterType: 'PHYSICAL',
      },
      {
        dayOfWeek: 3,
        startTime: '13:00',
        endTime: '13:40',
        roomId: roomA110.id,
        masterType: 'MOBILE',
      },
    ]) {
      await http()
        .post(`/api/v1/courses/${course.id}/timetable-slots`)
        .set(as.admin)
        .send({ ...slot, instructorUserId: users.kaya.id })
        .expect(201);
    }
    await http()
      .post(`/api/v1/terms/${term.id}/session-generation`)
      .set(as.admin)
      .expect(200);
    const sessions = (
      await http()
        .get(
          '/api/v1/me/schedule?from=2026-11-09T00:00:00Z&to=2026-11-23T00:00:00Z',
        )
        .set(as.kaya)
    ).body as { id: string; startsAt: string; version: number }[];
    return {
      ...data,
      monday: sessions[0],
      wednesday: sessions[1],
      nextWednesday: sessions[2],
    };
  }

  it('runs a Physical Master session: start, pause, resume, end (UC-07, SCN-04)', async () => {
    const { monday, as, tid } = await generated();
    const path = `/api/v1/sessions/${monday.id}`;

    clock.set('2026-11-09T05:40:00Z'); // 08:40, 20 minutes early
    const early = await http()
      .post(`${path}/start`)
      .set(as.kaya)
      .send({})
      .expect(409);
    expect(early.body.code).toBe('SESSION_TOO_EARLY');

    clock.set('2026-11-09T05:50:00Z');
    const started = await http()
      .post(`${path}/start`)
      .set(as.kaya)
      .set('If-Match', `"${monday.version}"`)
      .send({})
      .expect(200);
    expect(started.body).toMatchObject({
      state: 'ACTIVE',
      policy: { windowCount: 4, requiredCount: 3, toleranceMinutes: 5 },
      planVersion: 1,
    });
    expect(
      started.body.windows.map((w: { startsAt: string }) =>
        w.startsAt.slice(11, 16),
      ),
    ).toEqual(['06:00', '06:10', '06:20', '06:30']);
    await http()
      .post(`${path}/pause`)
      .set(as.kaya)
      .set('If-Match', `"${monday.version}"`)
      .expect(412);

    clock.set('2026-11-09T06:15:00Z');
    await http().post(`${path}/pause`).set(as.kaya).expect(200);
    clock.set('2026-11-09T06:25:00Z');
    const resumed = await http()
      .post(`${path}/resume`)
      .set(as.kaya)
      .expect(200);
    expect(resumed.body.planVersion).toBe(2);
    expect(
      resumed.body.windows.map((w: { endsAt: string }) =>
        w.endsAt.slice(11, 16),
      ),
    ).toEqual(['06:10', '06:30', '06:40', '06:50']);

    clock.set('2026-11-09T06:35:00Z');
    const ended = await http().post(`${path}/end`).set(as.kaya).expect(200);
    expect(ended.body.state).toBe('ENDED');
    expect(ended.body.windows).toHaveLength(3);

    const invalid = await http()
      .post(`${path}/cancel`)
      .set(as.kaya)
      .send({ reason: 'x' })
      .expect(409);
    expect(invalid.body).toMatchObject({
      code: 'SESSION_INVALID_STATE',
      details: { state: 'ENDED' },
    });

    const audit = await t.prisma.auditEntry.findMany({
      where: { institutionId: tid, entityId: monday.id },
      orderBy: { occurredAt: 'asc' },
    });
    expect(audit.map((a) => a.action)).toEqual([
      'SESSION_STARTED',
      'SESSION_PAUSED',
      'SESSION_RESUMED',
      'SESSION_ENDED',
    ]);
  });

  it('serves the Mobile Master plan only to the operating instructor (Fig. 10)', async () => {
    const { wednesday, as } = await generated();
    const path = `/api/v1/sessions/${wednesday.id}`;

    clock.set('2026-11-11T09:50:00Z'); // 12:50
    const plan = await http().get(`${path}/plan`).set(as.kaya).expect(200);
    expect(plan.body.windows).toHaveLength(4);
    expect(plan.body.windows[0]).toMatchObject({ index: 1, startsAt: null });
    const tokens = plan.body.windows.map(
      (w: { bleToken: string }) => w.bleToken,
    );
    expect(new Set(tokens).size).toBe(4);

    const row = await t.prisma.attendanceSession.findUniqueOrThrow({
      where: { id: wednesday.id },
    });
    const secret = t.app.get(SecretBox).open(row.identifierSecret);
    expect(tokens[2]).toBe(bleToken(secret, 3));

    await http().get(`${path}/plan`).set(as.elif).expect(403);

    await http().post(`${path}/start`).set(as.kaya).send({}).expect(200);
    const started = await http().get(`${path}/plan`).set(as.kaya).expect(200);
    expect(started.body.windows[0].startsAt).toBe('2026-11-11T10:00:00.000Z');
    expect(
      started.body.windows.map((w: { bleToken: string }) => w.bleToken),
    ).toEqual(tokens);
    const notOperator = await http()
      .get(`${path}/plan`)
      .set(as.aydin)
      .expect(403);
    expect(notOperator.body.code).toBe('NOT_SESSION_OPERATOR');
  });

  it('changes, moves or cancels a session (UC-07)', async () => {
    const { nextWednesday, monday, roomB204, roomA110, term, users, as } =
      await generated();
    const path = `/api/v1/sessions/${nextWednesday.id}`;

    const moved = await http()
      .patch(path)
      .set(as.kaya)
      .send({
        roomId: roomB204.id,
        masterType: 'PHYSICAL',
        additionalEvidenceEnabled: true,
      })
      .expect(200);
    expect(moved.body).toMatchObject({
      roomName: 'B-204',
      masterType: 'PHYSICAL',
      additionalEvidenceEnabled: true,
    });

    const cancelled = await http()
      .post(`${path}/cancel`)
      .set(as.kaya)
      .send({ reason: 'Public holiday' })
      .expect(200);
    expect(cancelled.body).toMatchObject({
      state: 'CANCELLED',
      cancelReason: 'Public holiday',
    });

    // MATH1101 occupies C-301 on Monday 09:10–10:00, so Monday's COMP4902 session cannot move there.
    const roomC301 = (
      await http()
        .post('/api/v1/rooms')
        .set(as.admin)
        .send({ name: 'C-301' })
        .expect(201)
    ).body;
    const math = (
      await http()
        .post('/api/v1/courses')
        .set(as.admin)
        .send({ termId: term.id, code: 'MATH1101', title: 'Calculus' })
        .expect(201)
    ).body;
    await http()
      .put(`/api/v1/courses/${math.id}/instructors`)
      .set(as.admin)
      .send({ userIds: [users.aydin.id] })
      .expect(200);
    await http()
      .post(`/api/v1/courses/${math.id}/timetable-slots`)
      .set(as.admin)
      .send({
        dayOfWeek: 1,
        startTime: '09:10',
        endTime: '10:00',
        roomId: roomC301.id,
        instructorUserId: users.aydin.id,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    await http()
      .post(`/api/v1/terms/${term.id}/session-generation`)
      .set(as.admin)
      .expect(200);

    const busy = await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ roomId: roomC301.id })
      .expect(409);
    expect(busy.body).toMatchObject({
      code: 'ROOM_CONFLICT',
      details: { conflicts: [{ courseCode: 'MATH1101' }] },
    });

    clock.set('2026-11-09T05:55:00Z');
    await http()
      .post(`/api/v1/sessions/${monday.id}/start`)
      .set(as.kaya)
      .send({})
      .expect(200);
    // During the lecture C-301 is still taken, A-110 is free.
    await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ roomId: roomC301.id })
      .expect(409);
    clock.set('2026-11-09T06:05:00Z');
    const movedLive = await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ roomId: roomA110.id })
      .expect(200);
    expect(movedLive.body).toMatchObject({
      state: 'ACTIVE',
      roomName: 'A-110',
      masterType: 'PHYSICAL',
    });

    // The classroom device fails: the instructor's phone takes over the same windows.
    const mobile = await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ masterType: 'MOBILE' })
      .expect(200);
    expect(mobile.body).toMatchObject({
      masterType: 'MOBILE',
      operatorUserId: users.kaya.id,
    });
    expect(mobile.body.windows).toEqual(movedLive.body.windows);
    const plan = await http()
      .get(`/api/v1/sessions/${monday.id}/plan`)
      .set(as.kaya)
      .expect(200);
    expect(plan.body.windows).toHaveLength(movedLive.body.windows.length);
    const back = await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ masterType: 'PHYSICAL' })
      .expect(200);
    expect(back.body).toMatchObject({
      masterType: 'PHYSICAL',
      operatorUserId: null,
    });
    // An admin who switches (from W08) does not broadcast: the instructor can.
    const byAdmin = await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.admin)
      .send({ masterType: 'MOBILE' })
      .expect(200);
    expect(byAdmin.body.operatorUserId).toBeNull();
    await http()
      .get(`/api/v1/sessions/${monday.id}/plan`)
      .set(as.kaya)
      .expect(200);
    await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ masterType: 'PHYSICAL' })
      .expect(200);

    await http()
      .post(`/api/v1/sessions/${monday.id}/end`)
      .set(as.kaya)
      .send({})
      .expect(200);
    const afterEnd = await http()
      .patch(`/api/v1/sessions/${monday.id}`)
      .set(as.kaya)
      .send({ roomId: roomB204.id })
      .expect(409);
    expect(afterEnd.body.code).toBe('SESSION_INVALID_STATE');
  });

  it('shows a session only to its institution, instructors and enrolled students', async () => {
    const { monday, as } = await generated();
    const otherTenant = await setUp();

    await http().get(`/api/v1/sessions/${monday.id}`).set(as.elif).expect(200);
    await http()
      .get(`/api/v1/sessions/${monday.id}`)
      .set(as.zeynep)
      .expect(404);
    await http()
      .get(`/api/v1/sessions/${monday.id}`)
      .set(otherTenant.as.admin)
      .expect(404);
    await http()
      .post(`/api/v1/sessions/${monday.id}/start`)
      .set(as.elif)
      .send({})
      .expect(403);
  });
});
