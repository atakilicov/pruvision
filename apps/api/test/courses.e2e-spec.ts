import request from 'supertest';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';

describe('Terms, courses and enrolments API (e2e, UC-12)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  async function tenant() {
    const institution = await fx.institution();
    const tid = institution.id;
    const admin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
    });
    const kaya = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
    });
    const aydin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'] }],
    });
    const elif = await fx.user({
      memberships: [{ institutionId: tid, roles: ['STUDENT'] }],
    });
    const can = await fx.user({
      memberships: [{ institutionId: tid, roles: ['STUDENT'] }],
    });
    return {
      tid,
      admin: {
        Authorization: `Bearer ${await t.token({ sub: admin.id, tid, roles: ['INSTITUTION_ADMIN'] })}`,
      },
      kaya: {
        ...kaya,
        auth: {
          Authorization: `Bearer ${await t.token({ sub: kaya.id, tid, roles: ['INSTRUCTOR'] })}`,
        },
      },
      aydin: {
        ...aydin,
        auth: {
          Authorization: `Bearer ${await t.token({ sub: aydin.id, tid, roles: ['INSTRUCTOR'] })}`,
        },
      },
      elif,
      can,
    };
  }

  beforeAll(async () => {
    t = await createTestApp();
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  it('manages terms and days without classes', async () => {
    const { admin } = await tenant();

    const invalid = await http()
      .post('/api/v1/terms')
      .set(admin)
      .send({
        name: '2026-27 Fall',
        startsOn: '2027-01-15',
        endsOn: '2026-09-28',
      })
      .expect(422);
    expect(invalid.body.code).toBe('TERM_DATES_INVALID');

    const term = await http()
      .post('/api/v1/terms')
      .set(admin)
      .send({
        name: '2026-27 Fall',
        startsOn: '2026-09-28',
        endsOn: '2027-01-15',
      })
      .expect(201);
    expect(term.body).toMatchObject({
      startsOn: '2026-09-28',
      endsOn: '2027-01-15',
    });
    await http()
      .post('/api/v1/terms')
      .set(admin)
      .send({
        name: '2026-27 Fall',
        startsOn: '2026-09-28',
        endsOn: '2027-01-15',
      })
      .expect(409);

    const exceptions = `/api/v1/terms/${term.body.id}/calendar-exceptions`;
    await http()
      .post(exceptions)
      .set(admin)
      .send({ date: '2026-10-29', reason: 'Republic Day' })
      .expect(201);
    await http()
      .post(exceptions)
      .set(admin)
      .send({ date: '2026-10-29', reason: 'Twice' })
      .expect(409);
    const outside = await http()
      .post(exceptions)
      .set(admin)
      .send({ date: '2027-03-01', reason: 'x' })
      .expect(422);
    expect(outside.body.code).toBe('DATE_OUTSIDE_TERM');
    expect((await http().get(exceptions).set(admin).expect(200)).body).toEqual([
      expect.objectContaining({ date: '2026-10-29', reason: 'Republic Day' }),
    ]);
    await http().delete(`${exceptions}/2026-10-29`).set(admin).expect(204);
    await http().delete(`${exceptions}/2026-10-29`).set(admin).expect(404);
    await http().delete(`${exceptions}/not-a-date`).set(admin).expect(400);
  });

  it('creates courses, assigns instructors and limits what instructors see', async () => {
    const { admin, kaya, aydin, elif } = await tenant();
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(admin)
        .send({ name: 'Fall', startsOn: '2026-09-28', endsOn: '2027-01-15' })
        .expect(201)
    ).body;

    const unknownTerm = await http()
      .post('/api/v1/courses')
      .set(admin)
      .send({ termId: kaya.id, code: 'X', title: 'X' })
      .expect(422);
    expect(unknownTerm.body.code).toBe('TERM_NOT_FOUND');

    const comp = (
      await http()
        .post('/api/v1/courses')
        .set(admin)
        .send({
          termId: term.id,
          code: 'COMP4902',
          title: 'Graduation Project I',
          department: 'Computer Eng.',
        })
        .expect(201)
    ).body;
    const math = (
      await http()
        .post('/api/v1/courses')
        .set(admin)
        .send({ termId: term.id, code: 'MATH1101', title: 'Calculus I' })
        .expect(201)
    ).body;
    const duplicate = await http()
      .post('/api/v1/courses')
      .set(admin)
      .send({ termId: term.id, code: 'COMP4902', title: 'Again' })
      .expect(409);
    expect(duplicate.body.code).toBe('COURSE_CODE_TAKEN');

    const notInstructor = await http()
      .put(`/api/v1/courses/${comp.id}/instructors`)
      .set(admin)
      .send({ userIds: [kaya.id, elif.id] })
      .expect(422);
    expect(notInstructor.body.details.userIds).toEqual([elif.id]);

    const assigned = await http()
      .put(`/api/v1/courses/${comp.id}/instructors`)
      .set(admin)
      .send({ userIds: [kaya.id] })
      .expect(200);
    expect(assigned.body.instructors).toEqual([
      { userId: kaya.id, fullName: 'Test User' },
    ]);
    await http()
      .put(`/api/v1/courses/${math.id}/instructors`)
      .set(admin)
      .send({ userIds: [aydin.id] })
      .expect(200);

    const adminList = await http()
      .get(`/api/v1/courses?termId=${term.id}`)
      .set(admin)
      .expect(200);
    expect(
      adminList.body.items.map((c: { code: string }) => c.code).sort(),
    ).toEqual(['COMP4902', 'MATH1101']);
    const kayaList = await http()
      .get('/api/v1/courses')
      .set(kaya.auth)
      .expect(200);
    expect(kayaList.body.items.map((c: { code: string }) => c.code)).toEqual([
      'COMP4902',
    ]);

    const forbidden = await http()
      .get(`/api/v1/courses/${math.id}`)
      .set(kaya.auth)
      .expect(403);
    expect(forbidden.body.code).toBe('COURSE_NOT_ASSIGNED');
    await http()
      .patch(`/api/v1/courses/${comp.id}`)
      .set(kaya.auth)
      .send({ title: 'x' })
      .expect(403);
  });

  it('enrols, withdraws and re-enrols students', async () => {
    const { admin, kaya, aydin, elif, can } = await tenant();
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(admin)
        .send({ name: 'Fall', startsOn: '2026-09-28', endsOn: '2027-01-15' })
    ).body;
    const course = (
      await http()
        .post('/api/v1/courses')
        .set(admin)
        .send({ termId: term.id, code: 'COMP4902', title: 'GP' })
    ).body;
    await http()
      .put(`/api/v1/courses/${course.id}/instructors`)
      .set(admin)
      .send({ userIds: [kaya.id] })
      .expect(200);
    const path = `/api/v1/courses/${course.id}/enrollments`;

    const wrong = await http()
      .post(path)
      .set(admin)
      .send({ studentUserIds: [elif.id, aydin.id] })
      .expect(422);
    expect(wrong.body).toMatchObject({
      code: 'NOT_A_STUDENT',
      details: { userIds: [aydin.id] },
    });

    const enrolled = await http()
      .post(path)
      .set(admin)
      .send({ studentUserIds: [elif.id, can.id] })
      .expect(200);
    expect(enrolled.body.map((e: { status: string }) => e.status)).toEqual([
      'ENROLLED',
      'ENROLLED',
    ]);

    const withdrawn = await http()
      .post(`${path}/${can.id}/withdraw`)
      .set(admin)
      .expect(200);
    expect(withdrawn.body).toMatchObject({ status: 'WITHDRAWN' });
    await http().post(`${path}/${can.id}/withdraw`).set(admin).expect(404);

    const kayaView = await http()
      .get(`${path}?status=ENROLLED`)
      .set(kaya.auth)
      .expect(200);
    expect(
      kayaView.body.items.map(
        (e: { studentUserId: string }) => e.studentUserId,
      ),
    ).toEqual([elif.id]);
    await http().get(path).set(aydin.auth).expect(403);

    const again = await http()
      .post(path)
      .set(admin)
      .send({ studentUserIds: [can.id] })
      .expect(200);
    expect(again.body[0]).toMatchObject({
      status: 'ENROLLED',
      withdrawnAt: null,
    });
    expect(
      await t.prisma.enrollment.count({ where: { courseId: course.id } }),
    ).toBe(2);
  });

  it('accepts invited members as instructors and students, but not deactivated ones', async () => {
    // People a SIS synchronisation adds stay INVITED until they set a password.
    const { tid, admin } = await tenant();
    const invited = (roles: ('INSTRUCTOR' | 'STUDENT')[]) =>
      fx.user({ memberships: [{ institutionId: tid, roles, status: 'INVITED' }] });
    const teacher = await invited(['INSTRUCTOR']);
    const student = await invited(['STUDENT']);
    const gone = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTRUCTOR'], status: 'INACTIVE' }],
    });
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(admin)
        .send({ name: 'Fall', startsOn: '2026-09-28', endsOn: '2027-01-15' })
    ).body;
    const course = (
      await http()
        .post('/api/v1/courses')
        .set(admin)
        .send({ termId: term.id, code: 'CSE2222', title: 'Synced' })
    ).body;
    const instructors = `/api/v1/courses/${course.id}/instructors`;
    const saved = await http()
      .put(instructors)
      .set(admin)
      .send({ userIds: [teacher.id] })
      .expect(200);
    expect(
      saved.body.instructors.map((i: { userId: string }) => i.userId),
    ).toEqual([teacher.id]);
    const rejected = await http()
      .put(instructors)
      .set(admin)
      .send({ userIds: [teacher.id, gone.id] })
      .expect(422);
    expect(rejected.body).toMatchObject({
      code: 'NOT_AN_INSTRUCTOR',
      details: { userIds: [gone.id] },
    });
    await http()
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(admin)
      .send({ studentUserIds: [student.id] })
      .expect(200);
  });

  it('isolates courses between institutions (NFR-S4)', async () => {
    const a = await tenant();
    const b = await tenant();
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(a.admin)
        .send({ name: 'Fall', startsOn: '2026-09-28', endsOn: '2027-01-15' })
    ).body;
    const course = (
      await http()
        .post('/api/v1/courses')
        .set(a.admin)
        .send({ termId: term.id, code: 'COMP4902', title: 'GP' })
    ).body;

    await http().get(`/api/v1/courses/${course.id}`).set(b.admin).expect(404);
    await http().get(`/api/v1/terms/${term.id}`).set(b.admin).expect(404);
    await http()
      .post(`/api/v1/courses/${course.id}/enrollments`)
      .set(b.admin)
      .send({ studentUserIds: [b.elif.id] })
      .expect(404);
    const crossTerm = await http()
      .post('/api/v1/courses')
      .set(b.admin)
      .send({ termId: term.id, code: 'X', title: 'X' })
      .expect(422);
    expect(crossTerm.body.code).toBe('TERM_NOT_FOUND');
  });
});
