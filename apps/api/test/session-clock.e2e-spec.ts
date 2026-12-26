import request from 'supertest';
import {
  NOT_HELD_REASON,
  SessionClock,
} from '../src/modules/scheduling/sessions/session-clock.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

// The clock works across all institutions, so the tests check their own sessions, not counts.
// Monday 9 Nov 2026: COMP4902 Monday 09:00–09:40 (Physical Master), Wednesday 13:00–13:40 (Mobile Master), Istanbul time.
const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));

describe('Session clock (e2e, SCN-01)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());
  const tick = (iso: string) => {
    clock.set(iso);
    return t.app.get(SessionClock).tick();
  };

  beforeAll(async () => {
    t = await createTestApp({ clock });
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
    const elif = await fx.user({
      memberships: [{ institutionId: tid, roles: ['STUDENT'] }],
    });
    const as = {
      admin: {
        Authorization: `Bearer ${await t.token({ sub: admin.id, tid, roles: ['INSTITUTION_ADMIN'] })}`,
      },
      kaya: {
        Authorization: `Bearer ${await t.token({ sub: kaya.id, tid, roles: ['INSTRUCTOR'] })}`,
      },
    };
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(as.admin)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-15' })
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
      .send({ studentUserIds: [elif.id] })
      .expect(200);
    for (const slot of [
      { dayOfWeek: 1, startTime: '09:00', masterType: 'PHYSICAL' },
      { dayOfWeek: 3, startTime: '13:00', masterType: 'MOBILE' },
    ]) {
      await http()
        .post(`/api/v1/courses/${course.id}/timetable-slots`)
        .set(as.admin)
        .send({
          ...slot,
          endTime: slot.startTime.replace(':00', ':40'),
          roomId: room.id,
          instructorUserId: kaya.id,
        })
        .expect(201);
    }
    await http()
      .post(`/api/v1/terms/${term.id}/session-generation`)
      .set(as.admin)
      .expect(200);
    const [monday, wednesday] = await t.prisma.attendanceSession.findMany({
      where: { courseId: course.id },
      orderBy: { startsAt: 'asc' },
    });
    return { tid, as, monday, wednesday };
  }

  it('starts Physical Master sessions at the planned time and ends them after the last window', async () => {
    const { tid, as, monday, wednesday } = await setUp();
    const session = () =>
      http().get(`/api/v1/sessions/${monday.id}`).set(as.kaya).expect(200);

    expect(await tick('2026-11-09T05:59:30Z')).toMatchObject({
      started: 0,
      ended: 0,
    });

    // The job runs 30 s late; the plan still starts exactly at 09:00 local time.
    expect(await tick('2026-11-09T06:00:30Z')).toMatchObject({
      started: 1,
      ended: 0,
    });
    const running = (await session()).body;
    expect(running).toMatchObject({
      state: 'ACTIVE',
      startedAt: '2026-11-09T06:00:00.000Z',
      operatorUserId: null,
    });
    expect(
      running.windows.map((w: { startsAt: string }) =>
        w.startsAt.slice(11, 16),
      ),
    ).toEqual(['06:00', '06:10', '06:20', '06:30']);

    expect(await tick('2026-11-09T06:39:59Z')).toMatchObject({
      started: 0,
      ended: 0,
    });
    expect(await tick('2026-11-09T06:40:00Z')).toMatchObject({
      started: 0,
      ended: 1,
    });
    expect((await session()).body.state).toBe('ENDED');

    // The end triggers the evaluation through the outbox.
    await t.app.get(OutboxRelay).drain();
    const records = await t.prisma.attendanceRecord.findMany({
      where: { sessionId: monday.id },
    });
    expect(records.map((r) => r.status)).toEqual(['REVIEW_REQUIRED']);

    const audit = await t.prisma.auditEntry.findMany({
      where: { institutionId: tid, entityId: monday.id },
      orderBy: { occurredAt: 'asc' },
    });
    expect(audit.map((a) => [a.action, a.actorType])).toEqual([
      ['SESSION_STARTED', 'SYSTEM'],
      ['SESSION_ENDED', 'SYSTEM'],
    ]);

    // Mobile Master sessions wait for the instructor.
    await tick('2026-11-11T10:00:30Z');
    expect(
      (
        await t.prisma.attendanceSession.findUniqueOrThrow({
          where: { id: wednesday.id },
        })
      ).state,
    ).toBe('SCHEDULED');
  });

  it('closes a lecture nobody started once it is over, without records or a message to students', async () => {
    const { tid, wednesday } = await setUp();
    const stored = () =>
      t.prisma.attendanceSession.findUniqueOrThrow({
        where: { id: wednesday.id },
      });

    // 13:00–13:40 Istanbul time; the instructor may still start it late.
    await tick('2026-11-11T10:39:59Z');
    expect((await stored()).state).toBe('SCHEDULED');

    expect((await tick('2026-11-11T10:40:00Z')).closed).toBeGreaterThan(0);
    expect(await stored()).toMatchObject({
      state: 'CANCELLED',
      cancelReason: NOT_HELD_REASON,
    });
    await tick('2026-11-11T10:41:00Z');
    expect((await stored()).state).toBe('CANCELLED');

    await t.app.get(OutboxRelay).drain();
    expect(
      await t.prisma.attendanceRecord.count({
        where: { sessionId: wednesday.id },
      }),
    ).toBe(0);
    expect(
      await t.prisma.notification.count({ where: { institutionId: tid } }),
    ).toBe(0);
    const audit = await t.prisma.auditEntry.findMany({
      where: { institutionId: tid, entityId: wednesday.id },
    });
    expect(audit.map((a) => [a.action, a.actorType])).toEqual([
      ['SESSION_CANCELLED', 'SYSTEM'],
    ]);
  });

  it('ends a session that was paused and never resumed, 30 minutes after its last window', async () => {
    const { as, wednesday } = await setUp();
    clock.set('2026-11-11T09:55:00Z');
    await http()
      .post(`/api/v1/sessions/${wednesday.id}/start`)
      .set(as.kaya)
      .send({})
      .expect(200);
    clock.set('2026-11-11T10:15:00Z');
    await http()
      .post(`/api/v1/sessions/${wednesday.id}/pause`)
      .set(as.kaya)
      .expect(200);

    const state = async () =>
      (
        await t.prisma.attendanceSession.findUniqueOrThrow({
          where: { id: wednesday.id },
        })
      ).state;
    await tick('2026-11-11T11:09:00Z');
    expect(await state()).toBe('PAUSED');
    await tick('2026-11-11T11:10:00Z');
    const ended = await t.prisma.attendanceSession.findUniqueOrThrow({
      where: { id: wednesday.id },
      include: { windows: { orderBy: { index: 'asc' } } },
    });
    expect(ended.state).toBe('ENDED');
    // The plan is cut where the pause began.
    expect(
      ended.windows.map((w) => w.endsAt.toISOString().slice(11, 16)),
    ).toEqual(['10:10', '10:15']);
  });
});
