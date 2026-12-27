import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { OutboxRelay } from '../../src/shared/outbox/outbox.relay.js';
import { Fixtures } from '../support/fixtures.js';
import { createTestApp, TestApp } from '../support/test-app.js';

// SCN-06 at the size the scenario describes: 1,250 enrolment rows, 12 of them
// with student numbers nobody has, and a column heading the mapping misses.
const VALID = 1_238;
const UNKNOWN = 12;

describe("Importing a term's enrolments (SCN-06)", () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  beforeAll(async () => {
    t = await createTestApp();
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  it('commits 1,238 rows and lists the 12 skipped ones', async () => {
    const tid = (await fx.institution()).id;
    const admin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
    });
    const auth = {
      Authorization: `Bearer ${await t.token({ sub: admin.id, tid, roles: ['INSTITUTION_ADMIN'] })}`,
    };
    const students = Array.from({ length: VALID }, (_, i) => ({
      id: randomUUID(),
      email: `import-${i}-${randomUUID()}@test.local`,
      number: `22TEST${String(i).padStart(4, '0')}`,
    }));
    students.forEach((s) => fx.track(s.email));
    await t.prisma.userAccount.createMany({
      data: students.map((s) => ({
        id: s.id,
        email: s.email,
        fullName: 'Test Student',
      })),
    });
    await t.prisma.membership.createMany({
      data: students.map((s) => ({
        userId: s.id,
        institutionId: tid,
        roles: ['STUDENT' as const],
        status: 'ACTIVE' as const,
        memberNumber: s.number,
      })),
    });
    const term = (
      await http()
        .post('/api/v1/terms')
        .set(auth)
        .send({
          name: 'Fall 2026',
          startsOn: '2026-09-21',
          endsOn: '2027-01-08',
        })
        .expect(201)
    ).body;
    await http()
      .post('/api/v1/courses')
      .set(auth)
      .send({ termId: term.id, code: 'COMP4902', title: 'GP' })
      .expect(201);

    const numbers = [
      ...students.map((s) => s.number),
      ...Array.from({ length: UNKNOWN }, (_, i) => `99UNKNOWN${i}`),
    ];
    const csv = [
      'Dönem;Kod Bilgisi;Öğrenci No',
      ...numbers.map((n) => `Fall 2026;COMP4902;${n}`),
    ].join('\n');
    const begin = performance.now();
    const job = (
      await http()
        .post('/api/v1/imports')
        .set(auth)
        .field('entityType', 'ENROLLMENTS')
        .attach('file', Buffer.from(csv), 'enrolments.csv')
        .expect(201)
    ).body;
    expect(job.totalRows).toBe(VALID + UNKNOWN);
    await http()
      .put(`/api/v1/imports/${job.id}/mapping`)
      .set(auth)
      .send({
        mapping: {
          Dönem: 'term',
          'Kod Bilgisi': 'courseCode',
          'Öğrenci No': 'studentNumber',
        },
      })
      .expect(202);
    await t.app.get(OutboxRelay).drain();
    const validated = performance.now();
    await http().post(`/api/v1/imports/${job.id}/commit`).set(auth).expect(202);
    await t.app.get(OutboxRelay).drain();
    const committed = performance.now();

    const enrolled = await t.prisma.enrollment.count({
      where: { institutionId: tid },
    });
    const skipped = await http()
      .get(`/api/v1/imports/${job.id}/skipped-rows.csv`)
      .set(auth)
      .expect(200);
    const skippedRows = skipped.text.trim().split('\r\n').length - 1;
    console.log(
      JSON.stringify({
        proposed: job.mapping,
        enrolled,
        skippedRows,
        uploadAndValidateMs: Math.round(validated - begin),
        commitMs: Math.round(committed - validated),
      }),
    );
    expect(enrolled).toBe(VALID);
    expect(skippedRows).toBe(UNKNOWN);
  }, 120_000);
});
