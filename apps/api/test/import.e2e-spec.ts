import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { OutboxRelay } from '../src/shared/outbox/outbox.relay.js';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';

const XLSX_USERS = readFileSync('test/fixtures/import-users.xlsx');
// Accounts in the XLSX fixture.
const CAGLA = 'cagla@uni.edu.tr';
const SUKRU = 'sukru@uni.edu.tr';

describe('Import API (e2e, UC-13, SCN-06)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());
  const drain = () => t.app.get(OutboxRelay).drain();

  beforeAll(async () => {
    t = await createTestApp();
    fx = new Fixtures(t.prisma);
    fx.track(CAGLA);
    fx.track(SUKRU);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  async function institution() {
    const tid = (await fx.institution()).id;
    const admin = await fx.user({
      memberships: [{ institutionId: tid, roles: ['INSTITUTION_ADMIN'] }],
    });
    const auth = {
      Authorization: `Bearer ${await t.token({ sub: admin.id, tid, roles: ['INSTITUTION_ADMIN'] })}`,
    };
    const upload = (entityType: string, name: string, data: Buffer) =>
      http()
        .post('/api/v1/imports')
        .set(auth)
        .field('entityType', entityType)
        .attach('file', data, name);
    return { tid, admin, auth, upload };
  }

  it('imports users from XLSX: mapping, validation, commit, invitations (UC-13 1–5)', async () => {
    const { tid, admin, auth, upload } = await institution();

    const uploaded = await upload(
      'USERS',
      'ogrenciler.xlsx',
      XLSX_USERS,
    ).expect(201);
    expect(uploaded.body).toMatchObject({
      status: 'MAPPING_PROPOSED',
      source: 'XLSX_FILE',
      totalRows: 2,
      detectedColumns: [
        'Ad Soyad',
        'E-posta',
        'Öğrenci No',
        'Rol',
        'Kayıt tarihi',
      ],
      mapping: {
        'Ad Soyad': 'fullName',
        'E-posta': 'email',
        'Öğrenci No': 'memberNumber',
        Rol: 'roles',
        'Kayıt tarihi': null,
      },
    });
    expect(uploaded.body.sample[0]['Ad Soyad']).toBe('Çağla Işık');
    expect(uploaded.body.fields).toContainEqual({
      key: 'email',
      required: true,
    });
    const id = uploaded.body.id;

    const badMapping = await http()
      .put(`/api/v1/imports/${id}/mapping`)
      .set(auth)
      .send({ mapping: { 'Ad Soyad': 'fullName', 'E-posta': 'email' } })
      .expect(422);
    expect(badMapping.body.code).toBe('MAPPING_INVALID');

    await http()
      .put(`/api/v1/imports/${id}/mapping`)
      .set(auth)
      .send({ mapping: uploaded.body.mapping })
      .expect(202);
    await drain();
    const validated = (
      await http().get(`/api/v1/imports/${id}`).set(auth).expect(200)
    ).body;
    expect(validated).toMatchObject({
      status: 'VALIDATED',
      validRows: 2,
      invalidRows: 0,
    });
    expect(validated.sample).toBeUndefined();

    await http().post(`/api/v1/imports/${id}/commit`).set(auth).expect(202);
    await drain();
    const committed = (
      await http().get(`/api/v1/imports/${id}`).set(auth).expect(200)
    ).body;
    expect(committed).toMatchObject({
      status: 'COMMITTED',
      committedRows: 2,
      skippedRows: 0,
    });

    const members = await t.prisma.membership.findMany({
      where: { institutionId: tid },
      include: { user: true },
      orderBy: { memberNumber: 'asc' },
    });
    expect(
      members
        .filter((m) => m.userId !== admin.id)
        .map((m) => [
          m.user.email,
          m.user.fullName,
          m.roles,
          m.memberNumber,
          m.status,
        ]),
    ).toEqual([
      [CAGLA, 'Çağla Işık', ['STUDENT'], '22001', 'INVITED'],
      [SUKRU, 'Şükrü Öğüt', ['STUDENT', 'INSTRUCTOR'], '22002', 'INVITED'],
    ]);
    expect(t.mailbox.lastTo(CAGLA)?.text).toMatch(/invitations\//);
    const audit = await t.prisma.auditEntry.findFirst({
      where: { institutionId: tid, action: 'IMPORT_COMMITTED', entityId: id },
    });
    expect(audit?.data).toMatchObject({
      entityType: 'USERS',
      CREATED: 2,
      SKIPPED: 0,
    });
    expect(audit?.actorId).toBe(admin.id);

    // The same file again changes nothing.
    const again = (
      await upload('USERS', 'ogrenciler.xlsx', XLSX_USERS).expect(201)
    ).body;
    await http()
      .put(`/api/v1/imports/${again.id}/mapping`)
      .set(auth)
      .send({ mapping: again.mapping })
      .expect(202);
    await drain();
    await http()
      .post(`/api/v1/imports/${again.id}/commit`)
      .set(auth)
      .expect(202);
    await drain();
    const second = await t.prisma.auditEntry.findFirst({
      where: { action: 'IMPORT_COMMITTED', entityId: again.id },
    });
    expect(second?.data).toMatchObject({
      CREATED: 0,
      UPDATED: 0,
      UNCHANGED: 2,
    });
  });

  it('reports invalid rows and offers them as skipped-rows.csv (SCN-06, 4a)', async () => {
    const { tid, auth, upload } = await institution();
    await http()
      .post('/api/v1/terms')
      .set(auth)
      .send({ name: 'Güz 2026', startsOn: '2026-09-21', endsOn: '2027-01-08' })
      .expect(201);
    const lecturer = `lecturer-${randomUUID()}@test.local`;
    fx.track(lecturer);
    await http()
      .post('/api/v1/users/invitations')
      .set(auth)
      .send({ email: lecturer, fullName: 'Deniz Kaya', roles: ['INSTRUCTOR'] })
      .expect(201);

    const csv = [
      'Dönem;Ders Kodu;Ders Adı;Bölüm;Öğretim Üyesi',
      `Güz 2026;COMP4902;Bitirme Projesi;Bilgisayar Mühendisliği;${lecturer}`,
      'Güz 2026;COMP4902;Tekrar;;',
      'Bahar 2027;COMP1001;Programlama;;',
      'Güz 2026;COMP2001;;;nobody@test.local',
    ].join('\n');
    const job = (
      await upload('COURSES', 'dersler.csv', Buffer.from(csv)).expect(201)
    ).body;
    expect(job.mapping).toEqual({
      Dönem: 'term',
      'Ders Kodu': 'code',
      'Ders Adı': 'title',
      Bölüm: 'department',
      'Öğretim Üyesi': 'instructorEmails',
    });
    await http()
      .put(`/api/v1/imports/${job.id}/mapping`)
      .set(auth)
      .send({ mapping: job.mapping })
      .expect(202);
    await drain();

    const invalid = (
      await http()
        .get(`/api/v1/imports/${job.id}/rows`)
        .query({ status: 'INVALID' })
        .set(auth)
        .expect(200)
    ).body;
    expect(
      invalid.items.map((r: { rowNumber: number; errors: unknown }) => [
        r.rowNumber,
        r.errors,
      ]),
    ).toEqual([
      [3, [{ field: '*', code: 'DUPLICATE_IN_FILE' }]],
      [4, [{ field: 'term', code: 'TERM_NOT_FOUND' }]],
      [5, [{ field: 'title', code: 'REQUIRED' }]],
    ]);

    await http().post(`/api/v1/imports/${job.id}/commit`).set(auth).expect(202);
    await drain();
    const course = await t.prisma.course.findFirstOrThrow({
      where: { code: 'COMP4902', institutionId: tid },
      include: { instructors: true },
    });
    expect(course.department).toBe('Bilgisayar Mühendisliği');
    expect(course.instructors).toHaveLength(1);

    const skipped = await http()
      .get(`/api/v1/imports/${job.id}/skipped-rows.csv`)
      .set(auth)
      .expect(200);
    expect(skipped.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(skipped.text.split('\r\n')).toEqual([
      '﻿row,Dönem,Ders Kodu,Ders Adı,Bölüm,Öğretim Üyesi,errors',
      '3,Güz 2026,COMP4902,Tekrar,,,*: DUPLICATE_IN_FILE',
      '4,Bahar 2027,COMP1001,Programlama,,,term: TERM_NOT_FOUND',
      '5,Güz 2026,COMP2001,,,nobody@test.local,title: REQUIRED',
      '',
    ]);

    // 4a: nothing valid to commit.
    const none = (
      await upload(
        'ROOMS',
        'rooms.csv',
        Buffer.from('name,capacity\nB-204,many\n'),
      ).expect(201)
    ).body;
    await http()
      .put(`/api/v1/imports/${none.id}/mapping`)
      .set(auth)
      .send({ mapping: none.mapping })
      .expect(202);
    await drain();
    const empty = await http()
      .post(`/api/v1/imports/${none.id}/commit`)
      .set(auth)
      .expect(409);
    expect(empty.body.code).toBe('NOTHING_TO_COMMIT');

    // Cancelled imports cannot be committed.
    const cancelled = (
      await upload('ROOMS', 'rooms.csv', Buffer.from('name\nB-205\n')).expect(
        201,
      )
    ).body;
    await http()
      .post(`/api/v1/imports/${cancelled.id}/cancel`)
      .set(auth)
      .expect(200);
    const late = await http()
      .post(`/api/v1/imports/${cancelled.id}/commit`)
      .set(auth)
      .expect(409);
    expect(late.body.code).toBe('IMPORT_STATE_CONFLICT');

    const wrongType = await upload(
      'ROOMS',
      'rooms.pdf',
      Buffer.from('%PDF'),
    ).expect(422);
    expect(wrongType.body.code).toBe('FILE_TYPE_NOT_SUPPORTED');
  });

  it('accepts JSON rows from an integration key and commits them (NFR-E1)', async () => {
    const { tid, auth } = await institution();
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
    const student = await fx.user({
      memberships: [{ institutionId: tid, roles: ['STUDENT'] }],
    });
    await t.prisma.membership.updateMany({
      where: { institutionId: tid, userId: student.id },
      data: { memberNumber: '22COMP1035' },
    });

    const created = (
      await http()
        .post('/api/v1/integrations/api-keys')
        .set(auth)
        .send({ name: 'OBS sync' })
        .expect(201)
    ).body;
    expect(created.key).toMatch(/^pvk_/);
    expect(created.keyPrefix).toBe(created.key.slice(0, 12));
    const key = { 'X-Api-Key': created.key };

    const submitted = await http()
      .post('/api/v1/integrations/imports')
      .set(key)
      .send({
        entityType: 'ENROLLMENTS',
        autoCommit: true,
        rows: [
          {
            term: 'Fall 2026',
            courseCode: 'comp4902',
            studentNumber: '22COMP1035',
          },
          {
            term: 'Fall 2026',
            courseCode: 'COMP4902',
            studentEmail: 'ghost@test.local',
          },
        ],
      })
      .expect(202);
    expect(submitted.body).toMatchObject({
      status: 'VALIDATING',
      source: 'API_JSON',
    });
    await drain(); // validation, which queues the commit
    await drain(); // commit
    const done = (
      await http()
        .get(`/api/v1/integrations/imports/${submitted.body.id}`)
        .set(key)
        .expect(200)
    ).body;
    expect(done).toMatchObject({
      status: 'COMMITTED',
      committedRows: 1,
      skippedRows: 1,
    });
    expect(
      await t.prisma.enrollment.count({
        where: { institutionId: tid, studentUserId: student.id },
      }),
    ).toBe(1);
    const audit = await t.prisma.auditEntry.findFirst({
      where: { action: 'IMPORT_COMMITTED', entityId: submitted.body.id },
    });
    expect(audit).toMatchObject({
      actorType: 'INTEGRATION',
      actorId: created.id,
    });

    const unknown = await http()
      .post('/api/v1/integrations/imports')
      .set(key)
      .send({ entityType: 'ROOMS', rows: [{ name: 'B-1', colour: 'red' }] })
      .expect(422);
    expect(unknown.body.code).toBe('UNKNOWN_FIELD');

    await http()
      .delete(`/api/v1/integrations/api-keys/${created.id}`)
      .set(auth)
      .expect(204);
    const revoked = await http()
      .post('/api/v1/integrations/imports')
      .set(key)
      .send({ entityType: 'ROOMS', rows: [{ name: 'B-1' }] })
      .expect(401);
    expect(revoked.body.code).toBe('API_KEY_INVALID');
    expect(
      (await http().get('/api/v1/integrations/api-keys').set(auth).expect(200))
        .body[0].revokedAt,
    ).not.toBeNull();
  });
});
