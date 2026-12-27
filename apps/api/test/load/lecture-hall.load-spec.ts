import { randomUUID } from 'node:crypto';
import { SecretBox } from '../../src/shared/crypto/secret-box.js';
import { bleToken } from '../../src/shared/identifiers/window-token.js';
import { OutboxRelay } from '../../src/shared/outbox/outbox.relay.js';
import { Fixtures } from '../support/fixtures.js';
import { createTestApp, TestApp } from '../support/test-app.js';
import { TestClock } from '../support/test-clock.js';

// NFR-P1 and NFR-P2: one lecture hall with 300 students. Every student submits
// the evidence of a window at the same moment, over real HTTP connections, and
// all records are evaluated when the session ends. The figures belong to the
// machine that runs the test; server and clients share it.
const STUDENTS = 300;
const WINDOWS = 4;
const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));
const utc = (time: string) => `2026-11-09T${time}:00.000Z`;

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};

describe('A lecture hall of 300 students (NFR-P1, NFR-P2)', () => {
  let t: TestApp;
  let fx: Fixtures;
  let base: string;

  beforeAll(async () => {
    t = await createTestApp({ clock });
    fx = new Fixtures(t.prisma);
    const { port } = t.app.getHttpServer().address() as { port: number };
    base = `http://127.0.0.1:${port}/api/v1`;
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  /**
   * Retries a refused connection like the phone does. 300 connections in one
   * instant can exceed the listen queue of the machine (128 on macOS); the
   * waiting time stays part of the measured latency.
   */
  let retries = 0;
  async function connect(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetch(url, init);
      } catch (error) {
        if (attempt === 10) throw error;
        retries++;
        await new Promise((done) => setTimeout(done, 50 * attempt));
      }
    }
  }

  async function call(
    method: string,
    path: string,
    token: string,
    body?: unknown,
  ) {
    const response = await connect(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(
        `${method} ${path}: ${response.status} ${await response.text()}`,
      );
    return response.json();
  }

  it('acknowledges 95% of submissions within 2 s and evaluates within 60 s', async () => {
    const { id: tid } = await fx.institution();
    const admin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
    });
    const kaya = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
    });
    const students = await Promise.all(
      Array.from({ length: STUDENTS }, () =>
        fx.user({ memberships: [{ institutionId: tid, roles: ['STUDENT'] }] }),
      ),
    );
    const asAdmin = await t.token({
      sub: admin.id,
      tid,
      roles: ['INSTITUTION_ADMIN'],
    });
    const asKaya = await t.token({ sub: kaya.id, tid, roles: ['INSTRUCTOR'] });
    const asStudents = await Promise.all(
      students.map((s) =>
        t.token({ sub: s.id, tid, roles: ['STUDENT'], did: randomUUID() }),
      ),
    );

    const term = await call('POST', '/terms', asAdmin, {
      name: 'Fall',
      startsOn: '2026-11-09',
      endsOn: '2026-11-10',
    });
    const room = await call('POST', '/rooms', asAdmin, { name: 'Hall 1' });
    const course = await call('POST', '/courses', asAdmin, {
      termId: term.id,
      code: 'COMP4902',
      title: 'GP',
    });
    await call('PUT', `/courses/${course.id}/instructors`, asAdmin, {
      userIds: [kaya.id],
    });
    for (let i = 0; i < STUDENTS; i += 100)
      await call('POST', `/courses/${course.id}/enrollments`, asAdmin, {
        studentUserIds: students.slice(i, i + 100).map((s) => s.id),
      });
    await call('POST', `/courses/${course.id}/timetable-slots`, asAdmin, {
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '09:40',
      roomId: room.id,
      instructorUserId: kaya.id,
      masterType: 'PHYSICAL',
    });
    await call('POST', `/terms/${term.id}/session-generation`, asAdmin);
    const session = await t.prisma.attendanceSession.findFirstOrThrow({
      where: { courseId: course.id },
    });

    clock.set(utc('05:55'));
    await call('POST', `/sessions/${session.id}/start`, asKaya, {});
    await t.app.get(OutboxRelay).drain();
    const { identifierSecret } =
      await t.prisma.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
      });
    const secret = t.app.get(SecretBox).open(identifierSecret);

    const latencies: number[] = [];
    const bursts: number[] = [];
    for (let window = 1; window <= WINDOWS; window++) {
      const observedAt = utc(`06:${window - 1}2`);
      clock.set(observedAt);
      const identifier = bleToken(secret, window);
      const burst = performance.now();
      const settled = await Promise.allSettled(
        asStudents.map(async (token) => {
          const begin = performance.now();
          const body = (await call('POST', '/me/evidence', token, {
            clientSentAt: observedAt,
            items: [
              {
                eventId: randomUUID(),
                source: 'BLE',
                sessionId: session.id,
                identifier,
                observedAt,
              },
            ],
          })) as { results: { status: string }[] };
          latencies.push(performance.now() - begin);
          return body.results[0].status;
        }),
      );
      bursts.push(performance.now() - burst);
      const results = settled.map((r) =>
        r.status === 'fulfilled' ? r.value : String(r.reason),
      );
      expect(results.filter((status) => status === 'ACCEPTED')).toHaveLength(
        STUDENTS,
      );
    }

    clock.set(utc('06:41'));
    const evaluation = performance.now();
    await call('POST', `/sessions/${session.id}/end`, asKaya, {});
    await t.app.get(OutboxRelay).drain();
    const evaluationMs = performance.now() - evaluation;
    const verified = await t.prisma.attendanceRecord.count({
      where: { sessionId: session.id, status: 'VERIFIED' },
    });

    console.log(
      JSON.stringify({
        requests: latencies.length,
        connectionRetries: retries,
        p50: Math.round(percentile(latencies, 0.5)),
        p95: Math.round(percentile(latencies, 0.95)),
        max: Math.round(Math.max(...latencies)),
        burstsMs: bursts.map(Math.round),
        evaluationMs: Math.round(evaluationMs),
        verified,
      }),
    );
    expect(percentile(latencies, 0.95)).toBeLessThan(2_000);
    expect(evaluationMs).toBeLessThan(60_000);
    expect(verified).toBe(STUDENTS);
  }, 120_000);
});
