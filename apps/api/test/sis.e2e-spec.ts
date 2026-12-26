import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DeviceChannel } from '../src/modules/devices/device-channel.js';
import { SisClient } from '../src/modules/sis/client/sis-client.js';
import {
  ConnectError,
  connectInstitution,
  parseTermLink,
} from '../src/modules/sis/cli/connect.js';
import { PushDispatcher } from '../src/modules/sis/push/push-dispatcher.js';
import { SyncRunner } from '../src/modules/sis/sync/sync-runner.js';
import { SecretBox } from '../src/shared/crypto/secret-box.js';
import { bleToken } from '../src/shared/identifiers/window-token.js';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { RecordingDeviceChannel } from './support/device-simulator.js';
import { Fixtures } from './support/fixtures.js';
import { SisStub, type StubSection } from './support/sis-stub.js';
import { createTestApp, TestApp } from './support/test-app.js';
import { TestClock } from './support/test-clock.js';

// Monday 9 Nov 2026, 08:00 in Istanbul.
const clock = new TestClock(new Date('2026-11-09T05:00:00Z'));
const utc = (time: string) => `2026-11-09T${time}:00.000Z`;
const SIS = '/api/v1/integrations/sis';

describe('SIS integration (e2e, sdd/sis-integration.md)', () => {
  let t: TestApp;
  let fx: Fixtures;
  let sis: SisStub;
  const http = () => request(t.app.getHttpServer());
  const drain = () => t.app.get(OutboxRelay).drain();
  const push = () => t.app.get(PushDispatcher).tick();

  beforeAll(async () => {
    t = await createTestApp({
      clock,
      overrides: [
        { provide: DeviceChannel, useValue: new RecordingDeviceChannel() },
      ],
    });
    fx = new Fixtures(t.prisma);
    sis = new SisStub();
    await sis.start();
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
    await sis.stop();
  });

  /** An institution with an admin, a term "Fall" and a fresh stub catalogue. */
  async function setUp() {
    clock.set(utc('05:00'));
    sis.sections = [];
    sis.received.length = 0;
    sis.sessions.clear();
    sis.failAttendanceWith = null;
    sis.failCatalogWith = null;
    const tid = (await fx.institution()).id;
    const admin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
    });
    const bearer = async (
      sub: string,
      roles: ('INSTITUTION_ADMIN' | 'INSTRUCTOR' | 'STUDENT')[],
      did?: string,
    ) => ({
      Authorization: `Bearer ${await t.token({ sub, tid, roles, ...(did && { did }) })}`,
    });
    const auth = await bearer(admin.id, ['INSTITUTION_ADMIN']);
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(auth)
        .send({ name: 'Fall', startsOn: '2026-11-09', endsOn: '2026-11-10' })
        .expect(201)
    ).body as { id: string };
    // Unique addresses per test, so that accounts do not collide across tests.
    const domain = `${randomUUID().slice(0, 8)}.sis.test`;
    const student = (no: string, fullName = `Student ${no}`) => {
      fx.track(`${no.toLowerCase()}@ogr.${domain}`);
      return { studentNo: no, fullName };
    };
    const instructor = (name: string) => {
      const email = `${name}@${domain}`;
      fx.track(email);
      return { email, fullName: `Dr. ${name}` };
    };
    const connect = (extra: Record<string, unknown> = {}) =>
      http()
        .put(SIS)
        .set(auth)
        .send({
          baseUrl: sis.baseUrl,
          apiKey: sis.apiKey,
          studentEmailTemplate: `{studentNo}@ogr.${domain}`,
          enabled: true,
          ...extra,
        });
    const linkTerm = () =>
      http()
        .put(`${SIS}/terms`)
        .set(auth)
        .send({ links: [{ year: 2026, semester: 'Fall', termId: term.id }] })
        .expect(200);
    const sync = async () => {
      const started = await http().post(`${SIS}/sync`).set(auth).expect(202);
      await t.app.get(SyncRunner).settled();
      return (
        await http().get(`${SIS}/runs/${started.body.id}`).set(auth).expect(200)
      ).body;
    };
    const courses = async () =>
      new Map(
        (
          await t.prisma.course.findMany({
            where: { institutionId: tid },
            include: { instructors: true, enrollments: true },
          })
        ).map((c) => [c.code, c]),
      );
    const member = (no: string) =>
      t.prisma.membership.findFirstOrThrow({
        where: { institutionId: tid, memberNumber: no },
        include: { user: true },
      });
    return {
      tid,
      admin,
      auth,
      bearer,
      term,
      domain,
      student,
      instructor,
      connect,
      linkTerm,
      sync,
      courses,
      member,
    };
  }

  it('stores the connection without ever returning the key', async () => {
    const { auth, connect, tid, domain } = await setUp();
    const empty = await http().get(SIS).set(auth).expect(200);
    expect(empty.body).toMatchObject({ configured: false, enabled: false });
    await http().post(`${SIS}/sync`).set(auth).expect(409);

    const noKey = await http()
      .put(SIS)
      .set(auth)
      .send({
        baseUrl: sis.baseUrl,
        studentEmailTemplate: `{studentNo}@${domain}`,
      })
      .expect(422);
    expect(noKey.body.code).toBe('SIS_API_KEY_REQUIRED');
    const badTemplate = await connect({
      studentEmailTemplate: 'no-placeholder@x.tr',
    });
    expect(badTemplate.status).toBe(422);
    expect(badTemplate.body.code).toBe('SIS_EMAIL_TEMPLATE_INVALID');
    const badUrl = await connect({ baseUrl: 'ftp://example.org' });
    expect(badUrl.body.code).toBe('SIS_BASE_URL_INVALID');

    const saved = await connect({
      baseUrl: `${sis.baseUrl}/api/integration/v1/`,
    }).expect(200);
    expect(saved.body).toMatchObject({
      configured: true,
      baseUrl: sis.baseUrl,
      apiKeyPrefix: sis.apiKey.slice(0, 12),
      enabled: true,
      inviteNewMembers: false,
      syncHourLocal: 4,
    });
    expect(JSON.stringify(saved.body)).not.toContain(sis.apiKey);
    const stored = await t.prisma.sisConnection.findUniqueOrThrow({
      where: { institutionId: tid },
    });
    expect(Buffer.from(stored.apiKey).toString('utf8')).not.toContain('emk_');
    expect(t.app.get(SecretBox).open(stored.apiKey).toString('utf8')).toBe(
      sis.apiKey,
    );

    const test = await http().post(`${SIS}/test`).set(auth).expect(200);
    expect(test.body).toMatchObject({
      error: null,
      active: { year: 2026, semester: 'Fall' },
    });

    // Settings change without the key; a new address needs the key again.
    await http()
      .put(SIS)
      .set(auth)
      .send({
        baseUrl: sis.baseUrl,
        studentEmailTemplate: `{studentNo}@ogr.${domain}`,
        syncHourLocal: 5,
      })
      .expect(200);
    const moved = await http()
      .put(SIS)
      .set(auth)
      .send({
        baseUrl: 'http://127.0.0.1:9',
        studentEmailTemplate: `{studentNo}@ogr.${domain}`,
      })
      .expect(422);
    expect(moved.body.code).toBe('SIS_API_KEY_REQUIRED');

    // A wrong key is reported by its code and remembered.
    await connect({ apiKey: `emk_${'x'.repeat(43)}` }).expect(200);
    const rejected = await http().post(`${SIS}/test`).set(auth).expect(200);
    expect(rejected.body.error).toBe('API_KEY_INVALID');
    expect((await http().get(SIS).set(auth)).body.lastError).toBe(
      'API_KEY_INVALID',
    );

    const audit = await t.prisma.auditEntry.findMany({
      where: { institutionId: tid, action: 'SIS_CONNECTION_CHANGED' },
    });
    expect(audit.length).toBe(3);
    expect(JSON.stringify(audit)).not.toContain('emk_');
  });

  it('is for institution admins only', async () => {
    const { tid, bearer } = await setUp();
    const kaya = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
    });
    await http()
      .get(SIS)
      .set(await bearer(kaya.id, ['INSTRUCTOR']))
      .expect(403);
    await http().get(SIS).expect(401);
  });

  it('creates courses, people and enrolments from the SIS, and repeats without changes (§7)', async () => {
    const s = await setUp();
    const kaya = s.instructor('kaya');
    const aydin = s.instructor('aydin');
    // A course made by hand before the link, with a student enrolled by hand.
    const soft = (
      await http()
        .post('/api/v1/courses')
        .set(s.auth)
        .send({ termId: s.term.id, code: 'SOFT3001', title: 'Typed by hand' })
        .expect(201)
    ).body as { id: string };
    const guest = await fx.user({
      memberships: [{ institutionId: s.tid, roles: ['STUDENT'] }],
    });
    await http()
      .post(`/api/v1/courses/${soft.id}/enrollments`)
      .set(s.auth)
      .send({ studentUserIds: [guest.id] })
      .expect(200);
    sis.sections = [
      {
        courseCode: 'COMP4902',
        sectionId: 1,
        nameEN: 'Graduation Project I',
        nameTR: 'Bitirme Projesi I',
        deptCode: 'COMP',
        instructor: kaya,
        students: [
          s.student('22COMP1035', 'Elif Yılmaz'),
          s.student('22COMP1040'),
          { ...s.student('22COMP1999'), status: 'DROPPED' },
        ],
      },
      {
        courseCode: 'COMP4902',
        sectionId: 2,
        nameTR: 'Bitirme Projesi I',
        instructor: aydin,
        students: [s.student('22COMP2001')],
      },
      {
        courseCode: 'SOFT3001',
        sectionId: 1,
        nameTR: 'Yazılım Mimarisi',
        instructor: kaya,
        students: [s.student('22SOFT3001')],
      },
    ];
    await s.connect().expect(200);

    // Nothing is linked yet: the run does nothing and says why.
    const idle = await s.sync();
    expect(idle).toMatchObject({
      status: 'COMPLETED',
      issues: [{ code: 'NO_LINKED_TERMS' }],
    });

    const terms = await http().get(`${SIS}/terms`).set(s.auth).expect(200);
    expect(terms.body.items).toEqual([
      {
        year: 2026,
        semester: 'Fall',
        sectionCount: 3,
        termId: null,
        termName: null,
      },
    ]);
    await s.linkTerm();
    const linked = await http().get(`${SIS}/terms`).set(s.auth).expect(200);
    expect(linked.body.items[0]).toMatchObject({
      termId: s.term.id,
      termName: 'Fall',
    });

    const first = await s.sync();
    expect(first).toMatchObject({
      status: 'COMPLETED',
      trigger: 'MANUAL',
      error: null,
      issues: [],
      counts: {
        sections: 3,
        coursesCreated: 2,
        coursesLinked: 1,
        membersCreated: 6,
        enrolled: 4,
        withdrawn: 0,
      },
    });
    const courses = await s.courses();
    expect([...courses.keys()].sort()).toEqual([
      'COMP4902-01',
      'COMP4902-02',
      'SOFT3001',
    ]);
    expect(courses.get('COMP4902-01')).toMatchObject({
      title: 'Bitirme Projesi I',
      department: 'COMP',
    });
    // The hand-made course is taken over, not duplicated, and its guest stays.
    expect(courses.get('SOFT3001')).toMatchObject({
      id: soft.id,
      title: 'Yazılım Mimarisi',
    });
    expect(
      courses
        .get('SOFT3001')!
        .enrollments.filter((e) => e.status === 'ENROLLED').length,
    ).toBe(2);

    const elif = await s.member('22COMP1035');
    expect(elif).toMatchObject({
      roles: ['STUDENT'],
      status: 'INVITED',
      user: { fullName: 'Elif Yılmaz', email: `22comp1035@ogr.${s.domain}` },
    });
    expect(
      courses
        .get('COMP4902-01')!
        .enrollments.map((e) => e.studentUserId)
        .sort(),
    ).toEqual([elif.userId, (await s.member('22COMP1040')).userId].sort());
    expect(
      await t.prisma.membership.count({
        where: { institutionId: s.tid, memberNumber: '22COMP1999' },
      }),
    ).toBe(0);
    const kayaMember = await t.prisma.membership.findFirstOrThrow({
      where: { institutionId: s.tid, user: { email: kaya.email } },
    });
    expect(kayaMember.roles).toEqual(['INSTRUCTOR']);
    expect(
      courses.get('COMP4902-01')!.instructors.map((i) => i.userId),
    ).toEqual([kayaMember.userId]);
    // Addresses built from a template get no e-mail unless the admin turns invitations on.
    expect(t.mailbox.lastTo(elif.user.email)).toBeUndefined();
    expect(t.mailbox.lastTo(kaya.email)).toBeUndefined();

    const sections = await http()
      .get(`${SIS}/sections`)
      .query({ termId: s.term.id })
      .set(s.auth)
      .expect(200);
    expect(
      sections.body.map((x: Record<string, unknown>) => [
        x.sectionKey,
        x.courseCode,
        x.createdBySync,
        x.students,
      ]),
    ).toEqual([
      ['COMP4902|Fall|2026|1', 'COMP4902-01', true, 2],
      ['COMP4902|Fall|2026|2', 'COMP4902-02', true, 1],
      ['SOFT3001|Fall|2026|1', 'SOFT3001', false, 1],
    ]);

    const second = await s.sync();
    expect(second.counts).toMatchObject({
      coursesCreated: 0,
      coursesLinked: 0,
      coursesUpdated: 0,
      membersCreated: 0,
      enrolled: 0,
      withdrawn: 0,
      issues: 0,
    });

    // The admin sends the invitation when the address is known to work.
    await http()
      .post(`/api/v1/users/${elif.userId}/invitation`)
      .set(s.auth)
      .expect(204);
    const token = t.mailbox.tokenFor(elif.user.email);
    await http()
      .post(`/api/v1/auth/invitations/${token}/accept`)
      .send({ password: 'Correct-Horse-42' })
      .expect(204);
    expect((await s.member('22COMP1035')).status).toBe('ACTIVE');
    await http()
      .post(`/api/v1/users/${elif.userId}/invitation`)
      .set(s.auth)
      .expect(409);

    expect(
      await t.prisma.auditEntry.count({
        where: { institutionId: s.tid, action: 'SIS_SYNC_COMPLETED' },
      }),
    ).toBe(3);
  });

  it('follows changes in the SIS: withdrawals, a new instructor, a removed section', async () => {
    const s = await setUp();
    const kaya = s.instructor('kaya');
    const aydin = s.instructor('aydin');
    const section = (sectionId: number, students: string[]): StubSection => ({
      courseCode: 'COMP4902',
      sectionId,
      nameTR: 'Bitirme Projesi I',
      instructor: kaya,
      students: students.map((no) => s.student(no)),
    });
    sis.sections = [section(1, ['A1', 'A2', 'A3']), section(2, ['B1'])];
    await s.connect({ inviteNewMembers: true }).expect(200);
    await s.linkTerm();
    await s.sync();
    // With invitations on, new people get the UC-11 e-mail.
    expect(t.mailbox.lastTo(kaya.email)?.text).toContain('/invitations/');
    expect(t.mailbox.lastTo(`a1@ogr.${s.domain}`)).toBeDefined();

    const before = await s.courses();
    const course = before.get('COMP4902-01')!;
    const guest = await fx.user({
      memberships: [{ institutionId: s.tid, roles: ['STUDENT'] }],
    });
    await http()
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(s.auth)
      .send({ studentUserIds: [guest.id] })
      .expect(200);

    // A2 leaves, A4 joins, A3 is marked as dropped, Dr. Aydın takes the section over, section 2 is deleted.
    sis.sections = [
      {
        ...section(1, ['A1', 'A4']),
        instructor: aydin,
        students: [
          s.student('A1'),
          s.student('A4'),
          { ...s.student('A3'), status: 'DROPPED' },
        ],
      },
    ];
    const run = await s.sync();
    expect(run).toMatchObject({
      status: 'COMPLETED',
      counts: {
        coursesUpdated: 1,
        coursesArchived: 1,
        sectionsRemoved: 1,
        enrolled: 1,
        withdrawn: 3,
        membersCreated: 2,
      },
    });
    const after = await s.courses();
    const status = new Map(
      after
        .get('COMP4902-01')!
        .enrollments.map((e) => [e.studentUserId, e.status]),
    );
    const id = async (no: string) => (await s.member(no)).userId;
    expect(status.get(await id('A1'))).toBe('ENROLLED');
    expect(status.get(await id('A2'))).toBe('WITHDRAWN');
    expect(status.get(await id('A3'))).toBe('WITHDRAWN');
    expect(status.get(await id('A4'))).toBe('ENROLLED');
    // Enrolled by hand, unknown to the SIS: never withdrawn by a run.
    expect(status.get(guest.id)).toBe('ENROLLED');
    const aydinId = (
      await t.prisma.membership.findFirstOrThrow({
        where: { institutionId: s.tid, user: { email: aydin.email } },
      })
    ).userId;
    expect(after.get('COMP4902-01')!.instructors.map((i) => i.userId)).toEqual([
      aydinId,
    ]);
    expect(after.get('COMP4902-02')!.archivedAt).not.toBeNull();

    // A returning student is enrolled again.
    sis.sections[0].students.push(s.student('A2'));
    expect((await s.sync()).counts).toMatchObject({
      enrolled: 1,
      withdrawn: 0,
    });
  });

  it('reports what it cannot match instead of guessing', async () => {
    const s = await setUp();
    // The template address belongs to a member with another number.
    const other = await fx.user({
      memberships: [{ institutionId: s.tid, roles: ['STUDENT'] }],
    });
    await t.prisma.userAccount.update({
      where: { id: other.id },
      data: { email: `c1@ogr.${s.domain}` },
    });
    fx.track(`c1@ogr.${s.domain}`);
    await t.prisma.membership.updateMany({
      where: { userId: other.id },
      data: { memberNumber: 'OTHER-9' },
    });
    // A member the admin deactivated.
    const gone = await fx.user({
      memberships: [
        { institutionId: s.tid, roles: ['STUDENT'], status: 'INACTIVE' },
      ],
    });
    await t.prisma.membership.updateMany({
      where: { userId: gone.id },
      data: { memberNumber: 'C2' },
    });
    sis.sections = [
      {
        courseCode: 'MATH1101',
        sectionId: 1,
        nameEN: 'Calculus',
        instructor: { email: 'not-an-address', fullName: 'Admin' },
        students: [s.student('C1'), s.student('C2'), s.student('C3')],
      },
    ];
    await s.connect().expect(200);
    await s.linkTerm();
    const run = await s.sync();
    expect(run.status).toBe('COMPLETED');
    expect(run.issues).toEqual(
      expect.arrayContaining([
        { code: 'INSTRUCTOR_EMAIL_INVALID', subject: 'MATH1101|Fall|2026|1' },
        { code: 'MEMBER_NUMBER_MISMATCH', subject: 'C1' },
        { code: 'MEMBER_INACTIVE', subject: 'C2' },
      ]),
    );
    const course = (await s.courses()).get('MATH1101-01')!;
    expect(course.title).toBe('Calculus');
    expect(course.instructors).toEqual([]);
    expect(course.enrollments.map((e) => e.studentUserId)).toEqual([
      (await s.member('C3')).userId,
    ]);

    // A failing SIS fails the run and changes nothing.
    sis.failCatalogWith = 500;
    sis.sections[0].students = [];
    const failed = await s.sync();
    expect(failed).toMatchObject({ status: 'FAILED', error: 'ERROR' });
    expect((await s.courses()).get('MATH1101-01')!.enrollments[0].status).toBe(
      'ENROLLED',
    );
  });

  it('stops before a mass withdrawal until the admin confirms (§7.5)', async () => {
    const s = await setUp();
    const numbers = Array.from({ length: 12 }, (_, i) => `M${i + 1}`);
    sis.sections = [
      {
        courseCode: 'PHYS1001',
        sectionId: 1,
        nameEN: 'Physics',
        instructor: null,
        students: numbers.map((no) => s.student(no)),
      },
    ];
    await s.connect().expect(200);
    await s.linkTerm();
    await s.sync();

    sis.sections[0].students = [s.student('M1')];
    const stopped = await s.sync();
    expect(stopped).toMatchObject({
      status: 'NEEDS_CONFIRMATION',
      counts: { wouldWithdraw: 11, linkedEnrolments: 12, withdrawn: 0 },
    });
    const enrolled = async () =>
      (await s.courses())
        .get('PHYS1001-01')!
        .enrollments.filter((e) => e.status === 'ENROLLED').length;
    expect(await enrolled()).toBe(12);

    await http()
      .post(`${SIS}/runs/${randomUUID()}/confirm`)
      .set(s.auth)
      .expect(404);
    await http()
      .post(`${SIS}/runs/${stopped.id}/confirm`)
      .set(s.auth)
      .expect(202);
    await t.app.get(SyncRunner).settled();
    const confirmed = (
      await http().get(`${SIS}/runs/${stopped.id}`).set(s.auth).expect(200)
    ).body;
    expect(confirmed).toMatchObject({
      status: 'COMPLETED',
      counts: { withdrawn: 11 },
    });
    expect(await enrolled()).toBe(1);
    await http()
      .post(`${SIS}/runs/${stopped.id}/confirm`)
      .set(s.auth)
      .expect(409);
  });

  it('merges sections taught together into one course', async () => {
    const s = await setUp();
    const kaya = s.instructor('kaya');
    const aydin = s.instructor('aydin');
    sis.sections = [
      {
        courseCode: 'COMP4902',
        sectionId: 1,
        nameTR: 'Bitirme',
        instructor: kaya,
        students: [s.student('S1')],
      },
      {
        courseCode: 'COMP4902',
        sectionId: 2,
        nameTR: 'Bitirme',
        instructor: aydin,
        students: [s.student('S2')],
      },
    ];
    await s.connect().expect(200);
    await s.linkTerm();
    await s.sync();

    const merged = await http()
      .post(`${SIS}/sections/merge`)
      .set(s.auth)
      .send({ sectionKeys: ['COMP4902|Fall|2026|2', 'COMP4902|Fall|2026|1'] })
      .expect(200);
    expect(
      merged.body.map((x: { courseCode: string }) => x.courseCode),
    ).toEqual(['COMP4902-01', 'COMP4902-01']);
    await s.sync();
    const courses = await s.courses();
    expect(courses.get('COMP4902-02')!.archivedAt).not.toBeNull();
    const course = courses.get('COMP4902-01')!;
    expect(
      course.enrollments.filter((e) => e.status === 'ENROLLED').length,
    ).toBe(2);
    expect(course.instructors.length).toBe(2);
    const enrolments = await t.prisma.sisEnrolment.findMany({
      where: { courseId: course.id, active: true },
      orderBy: { studentNo: 'asc' },
    });
    expect(enrolments.map((e) => [e.studentNo, e.sectionKey])).toEqual([
      ['S1', 'COMP4902|Fall|2026|1'],
      ['S2', 'COMP4902|Fall|2026|2'],
    ]);

    const unknown = await http()
      .post(`${SIS}/sections/assign`)
      .set(s.auth)
      .send({ sectionKeys: ['COMP4902|Spring|2031|1'], courseId: course.id })
      .expect(422);
    expect(unknown.body.code).toBe('SIS_TERM_NOT_LINKED');
  });

  /** One linked course with a session on Monday 09:00–09:40 Istanbul (06:00–06:40 UTC). */
  async function lecture() {
    const s = await setUp();
    const kaya = s.instructor('kaya');
    sis.sections = [
      {
        courseCode: 'COMP4902',
        sectionId: 1,
        nameTR: 'Bitirme Projesi I',
        instructor: kaya,
        students: [s.student('P1'), s.student('P2')],
      },
    ];
    await s.connect().expect(200);
    await s.linkTerm();
    await s.sync();
    const course = (await s.courses()).get('COMP4902-01')!;
    const kayaId = course.instructors[0].userId;
    const p1 = (await s.member('P1')).userId;
    const p2 = (await s.member('P2')).userId;
    // People created by the run have not accepted an invitation; the test acts for them.
    await t.prisma.membership.updateMany({
      where: { institutionId: s.tid, userId: { in: [kayaId, p1, p2] } },
      data: { status: 'ACTIVE' },
    });
    const guest = await fx.user({
      memberships: [{ institutionId: s.tid, roles: ['STUDENT'] }],
    });
    await http()
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(s.auth)
      .send({ studentUserIds: [guest.id] })
      .expect(200);
    const room = (
      await http()
        .post('/api/v1/rooms')
        .set(s.auth)
        .send({ name: 'B-204' })
        .expect(201)
    ).body as { id: string };
    await http()
      .post(`/api/v1/courses/${course.id}/timetable-slots`)
      .set(s.auth)
      .send({
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:40',
        roomId: room.id,
        instructorUserId: kayaId,
        masterType: 'PHYSICAL',
      })
      .expect(201);
    await http()
      .post(`/api/v1/terms/${s.term.id}/session-generation`)
      .set(s.auth)
      .expect(200);
    const session = await t.prisma.attendanceSession.findFirstOrThrow({
      where: { courseId: course.id },
    });
    const as = {
      kaya: await s.bearer(kayaId, ['INSTRUCTOR']),
      p1: await s.bearer(p1, ['STUDENT'], randomUUID()),
    };
    const command = (action: string, at: string) => {
      clock.set(utc(at));
      return http()
        .post(`/api/v1/sessions/${session.id}/${action}`)
        .set(as.kaya)
        .send({})
        .expect(200);
    };
    const attend = async (auth: Record<string, string>) => {
      const secret = t.app.get(SecretBox).open(session.identifierSecret);
      for (const [window, at] of [
        [1, '06:02'],
        [2, '06:12'],
        [3, '06:22'],
      ] as const) {
        clock.set(utc(at));
        await http()
          .post('/api/v1/me/evidence')
          .set(auth)
          .send({
            clientSentAt: utc(at),
            items: [
              {
                eventId: randomUUID(),
                source: 'BLE',
                sessionId: session.id,
                identifier: bleToken(secret, window),
                observedAt: utc(at),
              },
            ],
          })
          .expect(200);
      }
    };
    const records = async () =>
      new Map(
        (
          await http()
            .get(`/api/v1/sessions/${session.id}/records`)
            .set(as.kaya)
            .expect(200)
        ).body.map((r: { studentUserId: string }) => [r.studentUserId, r]),
      ) as Map<string, { recordId: string; status: string; version: number }>;
    const pushRow = () =>
      t.prisma.sisPush.findUnique({ where: { sessionId: session.id } });
    return {
      ...s,
      session,
      p1,
      p2,
      guest,
      as,
      command,
      attend,
      records,
      pushRow,
    };
  }

  it('pushes the evaluated session and every later decision (§5, §6)', async () => {
    const l = await lecture();
    await l.command('start', '05:55');
    await drain();
    await l.attend(l.as.p1);

    // A mark during class changes a record, but an unfinished session is never sent.
    const during = await l.records();
    await http()
      .post(`/api/v1/records/${during.get(l.guest.id)!.recordId}/marks`)
      .set(l.as.kaya)
      .send({ present: true, reason: 'Seen in class' })
      .expect(200);
    await drain();
    expect(await push()).toBe(0);
    expect(sis.received).toEqual([]);
    expect(await l.pushRow()).toMatchObject({
      dirty: false,
      deliveredAt: null,
    });

    await l.command('end', '06:40');
    await drain();
    expect(await push()).toBe(1);
    expect(sis.received.length).toBe(1);
    const first = sis.received[0];
    expect(first.sessionId).toBe(l.session.id);
    expect(first.body).toMatchObject({
      sectionKeys: ['COMP4902|Fall|2026|1'],
      startsAt: '2026-11-09T06:00:00Z',
      endsAt: '2026-11-09T06:40:00Z',
      state: 'ENDED',
      masterType: 'PHYSICAL',
      roomName: 'B-204',
    });
    // The student added by hand has no SIS section and is left out.
    expect(first.body.records).toEqual([
      {
        studentNo: 'P1',
        sectionKey: 'COMP4902|Fall|2026|1',
        status: 'PRESENT',
        pvStatus: 'VERIFIED',
        decidedAt: '2026-11-09T06:40:00Z',
      },
      {
        studentNo: 'P2',
        sectionKey: 'COMP4902|Fall|2026|1',
        status: 'UNDER_REVIEW',
        pvStatus: 'REVIEW_REQUIRED',
        decidedAt: '2026-11-09T06:40:00Z',
      },
    ]);
    expect(await l.pushRow()).toMatchObject({
      status: 'DELIVERED',
      dirty: false,
      skippedRecords: 1,
      deliveredRevision: first.body.revision,
    });
    // Nothing changed: nothing is sent.
    expect(await push()).toBe(0);

    // The instructor rejects P2: one more snapshot with a higher revision.
    clock.set(utc('07:00'));
    const p2 = (await l.records()).get(l.p2)!;
    await http()
      .post(`/api/v1/records/${p2.recordId}/reviews`)
      .set(l.as.kaya)
      .set('If-Match', `"${p2.version}"`)
      .send({ decision: 'REJECTED', reason: 'Not in class' })
      .expect(200);
    await drain();
    expect(await push()).toBe(1);
    const second = sis.received[1].body;
    expect(second.revision).toBeGreaterThan(first.body.revision);
    expect(second.records[1]).toMatchObject({
      studentNo: 'P2',
      status: 'ABSENT',
      pvStatus: 'REJECTED',
    });
    expect(sis.sessions.get(l.session.id)!.revision).toBe(second.revision);

    const list = await http()
      .get(`${SIS}/pushes`)
      .query({ status: 'DELIVERED' })
      .set(l.auth)
      .expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({
        sessionId: l.session.id,
        courseCode: 'COMP4902-01',
        status: 'DELIVERED',
        skippedRecords: 1,
        lastError: null,
      }),
    ]);
    expect((await http().get(SIS).set(l.auth)).body.pushes).toEqual({
      pending: 0,
      failed: 0,
      delivered: 1,
    });
  });

  it('retries a failing SIS with back-off, gives up on a rejection, and waits on a bad key', async () => {
    const l = await lecture();
    await l.command('start', '05:55');
    await drain();
    await l.command('end', '06:40');
    await drain();

    // 5xx: retried later, not at once.
    sis.failAttendanceWith = 503;
    expect(await push()).toBe(0);
    expect(await l.pushRow()).toMatchObject({
      status: 'PENDING',
      dirty: true,
      attempts: 1,
      lastError: 'ERROR',
    });
    expect(await push()).toBe(0);
    expect(sis.received.length).toBe(0);
    clock.set(utc('06:42'));
    expect(await push()).toBe(1);
    expect(await l.pushRow()).toMatchObject({
      status: 'DELIVERED',
      attempts: 0,
      lastError: null,
    });

    // 422: permanent until the admin retries.
    sis.failAttendanceWith = 422;
    await http()
      .post(`${SIS}/pushes/${l.session.id}/retry`)
      .set(l.auth)
      .expect(204);
    expect(await push()).toBe(0);
    expect(await l.pushRow()).toMatchObject({
      status: 'FAILED',
      lastError: 'PAYLOAD_INVALID',
    });
    clock.set(utc('09:00'));
    expect(await push()).toBe(0);
    const failed = await http()
      .get(`${SIS}/pushes`)
      .query({ status: 'FAILED' })
      .set(l.auth)
      .expect(200);
    expect(failed.body.length).toBe(1);
    await http()
      .post(`${SIS}/pushes/${l.session.id}/retry`)
      .set(l.auth)
      .expect(204);
    expect(await push()).toBe(1);
    await http()
      .post(`${SIS}/pushes/${randomUUID()}/retry`)
      .set(l.auth)
      .expect(404);

    // A revoked key stops the institution's pushes until the connection is saved again.
    await l.connect({ apiKey: `emk_${'x'.repeat(43)}` }).expect(200);
    await http()
      .post(`${SIS}/pushes/${l.session.id}/retry`)
      .set(l.auth)
      .expect(204);
    const before = sis.requests;
    expect(await push()).toBe(0);
    expect(sis.requests).toBe(before + 1);
    expect((await http().get(SIS).set(l.auth)).body.lastError).toBe(
      'API_KEY_INVALID',
    );
    expect(await push()).toBe(0);
    expect(sis.requests).toBe(before + 1);
    await l.connect().expect(200);
    expect(await push()).toBe(1);

    // A disabled connection sends nothing.
    await l.connect({ enabled: false }).expect(200);
    await http()
      .post(`${SIS}/pushes/${l.session.id}/retry`)
      .set(l.auth)
      .expect(204);
    expect(await push()).toBe(0);
  });

  it('runs once a day at the connection hour, in the institution time zone', async () => {
    const s = await setUp();
    sis.sections = [
      {
        courseCode: 'CHEM1001',
        sectionId: 1,
        nameEN: 'Chemistry',
        instructor: null,
        students: [],
      },
    ];
    await s.connect({ syncHourLocal: 9 }).expect(200);
    await s.linkTerm();
    const runner = t.app.get(SyncRunner);
    const runs = () =>
      t.prisma.sisSyncRun.findMany({ where: { institutionId: s.tid } });
    const tick = async () => {
      await runner.tick();
      await runner.settled();
    };
    // 08:30 in Istanbul: too early.
    clock.set(utc('05:30'));
    await tick();
    expect(await runs()).toEqual([]);
    // 09:05 in Istanbul.
    clock.set(utc('06:05'));
    await tick();
    await tick();
    expect(await runs()).toMatchObject([
      { trigger: 'SCHEDULED', status: 'COMPLETED', startedByUserId: null },
    ]);
    expect((await s.courses()).has('CHEM1001-01')).toBe(true);
    clock.set('2026-11-10T06:05:00.000Z');
    await tick();
    expect((await runs()).length).toBe(2);
  });

  it('is connected from the server by the operator command, and then synchronises by itself', async () => {
    const s = await setUp();
    sis.sections = [
      {
        courseCode: 'BIO1001',
        sectionId: 1,
        nameEN: 'Biology',
        instructor: s.instructor('darwin'),
        students: [s.student('B1')],
      },
    ];
    const { slug } = await t.prisma.institution.findUniqueOrThrow({
      where: { id: s.tid },
    });
    const run = (extra: Record<string, unknown> = {}) =>
      connectInstitution(
        t.prisma,
        t.app.get(SecretBox),
        new SisClient(),
        {
          institution: slug,
          baseUrl: sis.baseUrl,
          apiKey: sis.apiKey,
          studentEmailTemplate: `{studentNo}@ogr.${s.domain}`,
          terms: [parseTermLink('2026:Fall=Fall')],
          enabled: true,
          allowInsecure: true,
          ...extra,
        },
        clock.now(),
      );

    // A key the SIS refuses, or a term it does not have, saves nothing.
    await expect(
      run({ apiKey: `emk_${'x'.repeat(43)}` }),
    ).rejects.toMatchObject({ code: 'API_KEY_INVALID' });
    await expect(
      run({ terms: [parseTermLink('2026:Spring=Fall')] }),
    ).rejects.toBeInstanceOf(ConnectError);
    await expect(
      run({ terms: [parseTermLink('2026:Fall=No such term')] }),
    ).rejects.toBeInstanceOf(ConnectError);
    expect(
      await t.prisma.sisConnection.findUnique({
        where: { institutionId: s.tid },
      }),
    ).toBeNull();

    const result = await run();
    expect(result.linked).toEqual([
      { year: 2026, semester: 'Fall', termName: 'Fall' },
    ]);
    // Running it again changes nothing.
    await run();
    const view = await http().get(SIS).set(s.auth).expect(200);
    expect(view.body).toMatchObject({
      configured: true,
      baseUrl: sis.baseUrl,
      apiKeyPrefix: sis.apiKey.slice(0, 12),
      enabled: true,
      lastError: null,
    });
    expect(
      await t.prisma.sisTermLink.count({ where: { institutionId: s.tid } }),
    ).toBe(1);
    expect(
      await t.prisma.auditEntry.findFirst({
        where: { institutionId: s.tid, action: 'SIS_CONNECTION_CHANGED' },
      }),
    ).toMatchObject({ actorType: 'SYSTEM' });

    // The running API picks the connection up at its next check.
    const runner = t.app.get(SyncRunner);
    await runner.tick();
    await runner.settled();
    expect((await s.courses()).has('BIO1001-01')).toBe(true);
    expect((await s.member('B1')).user.email).toBe(`b1@ogr.${s.domain}`);
  });
});
