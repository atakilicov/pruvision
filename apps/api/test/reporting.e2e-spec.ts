import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { RetentionJob } from '../src/modules/reporting/retention/retention-job.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

// Monday 9 Nov 2026, 12:00 UTC = 15:00 in Istanbul.
const NOW = new Date('2026-11-09T12:00:00Z');
const clock = new TestClock(NOW);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

type Status =
  'PENDING' | 'VERIFIED' | 'REVIEW_REQUIRED' | 'MANUALLY_APPROVED' | 'REJECTED';
type Role = 'INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT';

describe('Reporting API (e2e, UC-10, UC-17, W02)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());
  const drain = () => t.app.get(OutboxRelay).drain();

  beforeAll(async () => {
    t = await createTestApp({ clock });
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  /**
   * COMP4902 with three held sessions and one ahead:
   *   s1 (-14 d): Elif VERIFIED, Can VERIFIED,          Mert REJECTED
   *   s2 (-7 d):  Elif VERIFIED, Can MANUALLY_APPROVED, Mert REVIEW_REQUIRED
   *   s3 (today): Elif VERIFIED, Can REJECTED,          Mert REJECTED
   * Elif 3/3, Can 2/3 (below 70 %), Mert 0/2 with one open.
   */
  async function scenario() {
    clock.set(NOW.toISOString());
    const institution = await fx.institution();
    const tid = institution.id;
    const person = async (fullName: string, roles: Role[]) => {
      const user = await fx.user({
        memberships: [{ institutionId: tid, roles }],
      });
      await t.prisma.userAccount.update({
        where: { id: user.id },
        data: { fullName },
      });
      return {
        id: user.id,
        auth: {
          Authorization: `Bearer ${await t.token({ sub: user.id, tid, roles })}`,
        },
      };
    };
    const admin = await person('Ada Admin', ['INSTITUTION_ADMIN']);
    const kaya = await person('Deniz Kaya', ['INSTRUCTOR']);
    const aydin = await person('Selin Aydın', ['INSTRUCTOR']);
    const elif = await person('Elif Şahin', ['STUDENT']);
    const can = await person('Can Öztürk', ['STUDENT']);
    const mert = await person('Mert Çelik', ['STUDENT']);

    const term = await t.prisma.term.create({
      data: {
        institutionId: tid,
        name: 'Fall',
        startsOn: new Date('2026-09-21'),
        endsOn: new Date('2027-01-08'),
      },
    });
    const room = await t.prisma.room.create({
      data: { institutionId: tid, name: 'B-204' },
    });
    const course = await t.prisma.course.create({
      data: {
        institutionId: tid,
        termId: term.id,
        code: 'COMP4902',
        title: 'Graduation Project',
        department: 'Computer Engineering',
        instructors: { create: { userId: kaya.id } },
        enrollments: {
          create: [elif, can, mert].map((s) => ({
            institutionId: tid,
            studentUserId: s.id,
          })),
        },
      },
    });
    const session = (startsAt: Date, state: 'ENDED' | 'SCHEDULED') =>
      t.prisma.attendanceSession.create({
        data: {
          institutionId: tid,
          courseId: course.id,
          roomId: room.id,
          instructorUserId: kaya.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 40 * 60_000),
          state,
          masterType: 'PHYSICAL',
          identifierSecret: randomBytes(32),
        },
      });
    const s1 = await session(daysAgo(14.25), 'ENDED');
    const s2 = await session(daysAgo(7.25), 'ENDED');
    const s3 = await session(daysAgo(0.25), 'ENDED');
    await session(new Date(NOW.getTime() + 7 * 86_400_000), 'SCHEDULED');

    const record = (
      sessionId: string,
      studentUserId: string,
      status: Status,
      createdAt: Date,
    ) =>
      t.prisma.attendanceRecord.create({
        data: {
          institutionId: tid,
          sessionId,
          courseId: course.id,
          studentUserId,
          status,
          createdAt,
          evaluatedAt: status === 'PENDING' ? null : createdAt,
        },
      });
    for (const [s, statuses] of [
      [s1, ['VERIFIED', 'VERIFIED', 'REJECTED']],
      [s2, ['VERIFIED', 'MANUALLY_APPROVED', 'REVIEW_REQUIRED']],
      [s3, ['VERIFIED', 'REJECTED', 'REJECTED']],
    ] as const) {
      for (const [i, student] of [elif, can, mert].entries()) {
        await record(s.id, student.id, statuses[i], s.startsAt);
      }
    }
    return {
      tid,
      admin,
      kaya,
      aydin,
      elif,
      can,
      mert,
      course,
      s2,
      record,
      session,
    };
  }

  it('reports a course per student and per session (UC-10)', async () => {
    const { kaya, aydin, admin, course, s2 } = await scenario();
    const report = (
      await http()
        .get(`/api/v1/reports/courses/${course.id}`)
        .set(kaya.auth)
        .expect(200)
    ).body;

    expect(report.minAttendanceRatio).toBe(0.7);
    expect(report.sessions).toHaveLength(3);
    expect(report.sessions[1].counts).toEqual({
      PENDING: 0,
      VERIFIED: 1,
      REVIEW_REQUIRED: 1,
      MANUALLY_APPROVED: 1,
      REJECTED: 0,
    });
    expect(
      report.students.map(
        (s: { fullName: string; tally: unknown; belowThreshold: boolean }) => [
          s.fullName,
          s.tally,
          s.belowThreshold,
        ],
      ),
    ).toEqual([
      ['Can Öztürk', { attended: 2, absent: 1, open: 0, ratio: 0.6667 }, true],
      ['Elif Şahin', { attended: 3, absent: 0, open: 0, ratio: 1 }, false],
      ['Mert Çelik', { attended: 0, absent: 2, open: 1, ratio: 0 }, true],
    ]);
    expect(report.totals).toEqual({
      attended: 5,
      absent: 3,
      open: 1,
      ratio: 0.625,
    });

    const week = (
      await http()
        .get(`/api/v1/reports/courses/${course.id}`)
        .query({
          from: new Date(s2.startsAt.getTime() - 60_000).toISOString(),
          to: new Date(s2.startsAt.getTime() + 60_000).toISOString(),
        })
        .set(admin.auth)
        .expect(200)
    ).body;
    expect(week.sessions.map((s: { id: string }) => s.id)).toEqual([s2.id]);

    const denied = await http()
      .get(`/api/v1/reports/courses/${course.id}`)
      .set(aydin.auth)
      .expect(403);
    expect(denied.body.code).toBe('COURSE_NOT_ASSIGNED');
  });

  it('reports the institution per course (UC-17) and only to admins', async () => {
    const { admin, kaya, course } = await scenario();
    const report = (
      await http()
        .get('/api/v1/reports/institution')
        .query({ department: 'Computer Engineering' })
        .set(admin.auth)
        .expect(200)
    ).body;
    expect(report.courses).toHaveLength(1);
    expect(report.courses[0]).toMatchObject({
      course: { id: course.id, code: 'COMP4902' },
      sessionsHeld: 3,
      students: 3,
      studentsBelowThreshold: 2,
      tally: { attended: 5, absent: 3, open: 1 },
    });
    expect(report.totals.studentsBelowThreshold).toBe(2);

    await http().get('/api/v1/reports/institution').set(kaya.auth).expect(403);
  });

  it("shows today's figures on the dashboard (W02)", async () => {
    const { admin } = await scenario();
    const dashboard = (
      await http()
        .get('/api/v1/dashboard/institution')
        .set(admin.auth)
        .expect(200)
    ).body;
    expect(dashboard).toEqual({
      date: '2026-11-09',
      sessions: { today: 1, live: 0, ended: 1, cancelled: 0 },
      records: { verifiedToday: 1, awaitingReview: 1 },
      devices: { total: 0, online: 0, safeHold: 0, openAlerts: 0 },
    });
  });

  it('exports CSV and PDF in the background, for the requester only (UC-10 step 4)', async () => {
    const { tid, admin, kaya, aydin, course } = await scenario();
    const created = await http()
      .post('/api/v1/reports/exports')
      .set(kaya.auth)
      .send({
        scope: 'COURSE',
        format: 'CSV',
        filters: { courseId: course.id },
      })
      .expect(202);
    expect(created.body).toMatchObject({ status: 'PENDING', scope: 'COURSE' });
    const id = created.body.id;

    const early = await http()
      .get(`/api/v1/reports/exports/${id}/file`)
      .set(kaya.auth)
      .expect(409);
    expect(early.body.code).toBe('EXPORT_NOT_READY');

    await drain();
    const ready = (
      await http()
        .get(`/api/v1/reports/exports/${id}`)
        .set(kaya.auth)
        .expect(200)
    ).body;
    expect(ready.status).toBe('READY');
    expect(new Date(ready.expiresAt).getTime()).toBe(
      NOW.getTime() + 7 * 86_400_000,
    );

    const file = await http()
      .get(`/api/v1/reports/exports/${id}/file`)
      .set(kaya.auth)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(file.headers['content-disposition']).toMatch(
      /attachment; filename="pruvision-course-report-/,
    );
    const csv = (file.body as Buffer).toString('utf8');
    expect(csv.startsWith('﻿Öğrenci no,Ad soyad')).toBe(true);
    expect(csv).toContain(',Can Öztürk,2,1,0,"%66,7",Evet\r\n');

    await http()
      .get(`/api/v1/reports/exports/${id}`)
      .set(aydin.auth)
      .expect(404);
    expect(
      (
        await http().get('/api/v1/reports/exports').set(kaya.auth).expect(200)
      ).body.map((e: { id: string }) => e.id),
    ).toEqual([id]);

    const audit = await t.prisma.auditEntry.findFirst({
      where: { institutionId: tid, action: 'EXPORT_CREATED', entityId: id },
    });
    expect(audit?.actorId).toBe(kaya.id);

    // Institution exports are for admins only; course exports need a course.
    expect(
      (
        await http()
          .post('/api/v1/reports/exports')
          .set(kaya.auth)
          .send({ scope: 'INSTITUTION', format: 'PDF' })
          .expect(403)
      ).body.code,
    ).toBe('ADMIN_REQUIRED');
    expect(
      (
        await http()
          .post('/api/v1/reports/exports')
          .set(admin.auth)
          .send({ scope: 'COURSE', format: 'PDF', filters: {} })
          .expect(422)
      ).body.code,
    ).toBe('COURSE_REQUIRED');

    const pdf = await http()
      .post('/api/v1/reports/exports')
      .set(admin.auth)
      .send({
        scope: 'INSTITUTION',
        format: 'PDF',
        filters: { department: 'Computer Engineering' },
      })
      .expect(202);
    await drain();
    const pdfFile = await http()
      .get(`/api/v1/reports/exports/${pdf.body.id}/file`)
      .set(admin.auth)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdfFile.headers['content-type']).toBe('application/pdf');
    expect((pdfFile.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('deletes evidence, anonymises records, postpones open reviews and expires exports (UC-17)', async () => {
    const { tid, admin, kaya, course, elif, can, mert, record, session } =
      await scenario();
    await t.prisma.institutionSettings.create({
      data: {
        institutionId: tid,
        evidenceRetentionDays: 30,
        recordRetentionDays: 60,
      },
    });
    // 90 days ago: past both periods. 45 days ago: past the evidence period only.
    const old = await session(daysAgo(90), 'ENDED');
    const middle = await session(daysAgo(45), 'ENDED');
    const evidenceFor = async (r: { id: string; studentUserId: string }) =>
      t.prisma.attendanceEvidence.create({
        data: {
          institutionId: tid,
          recordId: r.id,
          studentUserId: r.studentUserId,
          eventId: randomUUID(),
          windowId: randomUUID(),
          windowIndex: 1,
          source: 'PHYSICAL_MASTER',
          status: 'VALID',
          observedAt: old.startsAt,
          correctedObservedAt: old.startsAt,
          receivedAt: old.startsAt,
        },
      });
    const oldElif = await record(old.id, elif.id, 'VERIFIED', old.startsAt);
    const oldMert = await record(
      old.id,
      mert.id,
      'REVIEW_REQUIRED',
      old.startsAt,
    );
    const middleCan = await record(
      middle.id,
      can.id,
      'VERIFIED',
      middle.startsAt,
    );
    for (const r of [oldElif, oldMert, middleCan]) await evidenceFor(r);
    await t.prisma.attendanceReview.create({
      data: {
        institutionId: tid,
        recordId: oldElif.id,
        reviewerUserId: kaya.id,
        decision: 'APPROVED',
        reason: 'Elif was at the hospital, report seen',
      },
    });

    const exported = await http()
      .post('/api/v1/reports/exports')
      .set(admin.auth)
      .send({ scope: 'INSTITUTION', format: 'CSV' })
      .expect(202);
    await drain();

    clock.set(new Date(NOW.getTime() + 8 * 86_400_000).toISOString());
    await t.app.get(RetentionJob).tick();

    const evidenceLeft = await t.prisma.attendanceEvidence.findMany({
      where: { institutionId: tid },
      select: { recordId: true },
    });
    expect(evidenceLeft.map((e) => e.recordId)).toEqual([oldMert.id]);

    const elifOld = await t.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: oldElif.id },
      include: { reviews: true },
    });
    expect(elifOld.studentUserId).not.toBe(elif.id);
    expect(elifOld.anonymisedAt).not.toBeNull();
    expect(elifOld.status).toBe('VERIFIED');
    expect(elifOld.reviews[0].reason).toBe('');
    const mertOld = await t.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: oldMert.id },
    });
    expect(mertOld.studentUserId).toBe(mert.id);
    const canMiddle = await t.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: middleCan.id },
    });
    expect(canMiddle.anonymisedAt).toBeNull();

    const runs = (
      await http().get('/api/v1/retention/runs').set(admin.auth).expect(200)
    ).body;
    expect(runs[0]).toMatchObject({
      evidenceDeleted: 2,
      recordsAnonymised: 1,
      postponed: 1,
      error: null,
    });

    // The anonymised record still counts for the session, not for a student.
    const report = (
      await http()
        .get(`/api/v1/reports/courses/${course.id}`)
        .set(kaya.auth)
        .expect(200)
    ).body;
    expect(report.sessions[0].counts.VERIFIED).toBe(1);
    expect(
      report.students.find((s: { userId: string }) => s.userId === elif.id)
        .tally.attended,
    ).toBe(3);

    const expired = await http()
      .get(`/api/v1/reports/exports/${exported.body.id}/file`)
      .set(admin.auth)
      .expect(409);
    expect(expired.body.code).toBe('EXPORT_EXPIRED');
  });
});
