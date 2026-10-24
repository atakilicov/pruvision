import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Fixtures } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';

const RULES = {
  windowCount: 4,
  requiredCount: 3,
  toleranceMinutes: 5,
  additionalEvidenceAllowed: true,
};
const DEFAULT_POLICY = {
  ...RULES,
  minAttendanceRatio: 0.75,
  limits: { windowCountMin: 3, windowCountMax: 6, toleranceMinutesMax: 10 },
};

describe('Policy API (e2e, UC-08, UC-16)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  async function tenant() {
    const institution = await fx.institution();
    const admin = await fx.user({
      memberships: [
        { institutionId: institution.id, roles: ['INSTITUTION_ADMIN'] },
      ],
    });
    const instructor = await fx.user({
      memberships: [{ institutionId: institution.id, roles: ['INSTRUCTOR'] }],
    });
    const other = await fx.user({
      memberships: [{ institutionId: institution.id, roles: ['INSTRUCTOR'] }],
    });
    const tid = institution.id;
    return {
      institution,
      admin: {
        ...admin,
        token: await t.token({
          sub: admin.id,
          tid,
          roles: ['INSTITUTION_ADMIN'],
        }),
      },
      instructor: {
        ...instructor,
        token: await t.token({
          sub: instructor.id,
          tid,
          roles: ['INSTRUCTOR'],
        }),
      },
      other: {
        ...other,
        token: await t.token({ sub: other.id, tid, roles: ['INSTRUCTOR'] }),
      },
    };
  }

  async function courseFor(tenantData: Awaited<ReturnType<typeof tenant>>) {
    const auth = { Authorization: `Bearer ${tenantData.admin.token}` };
    const term = await http()
      .post('/api/v1/terms')
      .set(auth)
      .send({
        name: `Fall ${randomUUID()}`,
        startsOn: '2026-09-28',
        endsOn: '2027-01-15',
      })
      .expect(201);
    const course = await http()
      .post('/api/v1/courses')
      .set(auth)
      .send({
        termId: term.body.id,
        code: 'COMP4902',
        title: 'Graduation Project I',
      })
      .expect(201);
    await http()
      .put(`/api/v1/courses/${course.body.id}/instructors`)
      .set(auth)
      .send({ userIds: [tenantData.instructor.id] })
      .expect(200);
    return course.body.id as string;
  }

  beforeAll(async () => {
    t = await createTestApp();
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  describe('institution default (UC-16)', () => {
    it('starts with the system default of RAD Fig. 2', async () => {
      const { instructor } = await tenant();

      const res = await http()
        .get('/api/v1/policies/default')
        .set('Authorization', `Bearer ${instructor.token}`)
        .expect(200);

      expect(res.body).toMatchObject({
        source: 'SYSTEM',
        version: 0,
        rules: RULES,
        updatedAt: null,
      });
    });

    it('validates, versions and audits the default', async () => {
      const { admin, instructor, institution } = await tenant();
      const auth = { Authorization: `Bearer ${admin.token}` };

      const invalid = await http()
        .put('/api/v1/policies/default')
        .set(auth)
        .send({ ...DEFAULT_POLICY, requiredCount: 5 })
        .expect(422);
      expect(invalid.body).toMatchObject({
        code: 'POLICY_INVALID',
        details: {
          violations: [
            { field: 'requiredCount', rule: 'EXCEEDS_WINDOW_COUNT' },
          ],
        },
      });

      const saved = await http()
        .put('/api/v1/policies/default')
        .set(auth)
        .set('If-Match', '"0"')
        .send(DEFAULT_POLICY)
        .expect(200);
      expect(saved.body).toMatchObject({
        source: 'INSTITUTION',
        version: 1,
        minAttendanceRatio: 0.75,
      });

      const stale = await http()
        .put('/api/v1/policies/default')
        .set(auth)
        .set('If-Match', '"0"')
        .send(DEFAULT_POLICY)
        .expect(412);
      expect(stale.body).toMatchObject({
        code: 'POLICY_VERSION_MISMATCH',
        details: { currentVersion: 1 },
      });

      await http()
        .put('/api/v1/policies/default')
        .set('Authorization', `Bearer ${instructor.token}`)
        .send(DEFAULT_POLICY)
        .expect(403);

      const audit = await t.prisma.auditEntry.count({
        where: { institutionId: institution.id, action: 'POLICY_CHANGED' },
      });
      expect(audit).toBe(1);
    });

    it('gives concurrent saves distinct version numbers', async () => {
      const { admin } = await tenant();
      const save = () =>
        http()
          .put('/api/v1/policies/default')
          .set('Authorization', `Bearer ${admin.token}`)
          .send(DEFAULT_POLICY);

      const results = await Promise.all([save(), save(), save()]);

      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      const versions = await http()
        .get('/api/v1/policies/default/versions')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect(versions.body.map((v: { version: number }) => v.version)).toEqual([
        3, 2, 1,
      ]);
    });
  });

  describe('course policy (UC-08)', () => {
    it('lets the assigned instructor override the default within the limits', async () => {
      const data = await tenant();
      const courseId = await courseFor(data);
      await http()
        .put('/api/v1/policies/default')
        .set('Authorization', `Bearer ${data.admin.token}`)
        .send(DEFAULT_POLICY)
        .expect(200);
      const auth = { Authorization: `Bearer ${data.instructor.token}` };
      const path = `/api/v1/courses/${courseId}/policy`;

      const inherited = await http().get(path).set(auth).expect(200);
      expect(inherited.body).toMatchObject({
        source: 'INSTITUTION',
        version: 0,
        limits: DEFAULT_POLICY.limits,
      });

      const outside = await http()
        .put(path)
        .set(auth)
        .send({ ...RULES, windowCount: 8, toleranceMinutes: 15 })
        .expect(422);
      expect(outside.body.details.violations).toEqual([
        { field: 'windowCount', rule: 'OUTSIDE_LIMITS' },
        { field: 'toleranceMinutes', rule: 'OUTSIDE_LIMITS' },
      ]);

      const own = await http()
        .put(path)
        .set(auth)
        .set('If-Match', '0')
        .send({ ...RULES, windowCount: 6, requiredCount: 4 })
        .expect(200);
      expect(own.body).toMatchObject({
        source: 'COURSE',
        version: 1,
        rules: { windowCount: 6, requiredCount: 4 },
      });
      await http()
        .put(path)
        .set(auth)
        .set('If-Match', '0')
        .send(RULES)
        .expect(412);

      const reverted = await http().delete(path).set(auth).expect(200);
      expect(reverted.body).toMatchObject({
        source: 'INSTITUTION',
        version: 0,
      });
      const again = await http().delete(path).set(auth).expect(404);
      expect(again.body.code).toBe('COURSE_POLICY_NOT_FOUND');

      const history = await http()
        .get(`${path}/versions`)
        .set(auth)
        .expect(200);
      expect(history.body).toHaveLength(1);
      expect(history.body[0].retiredAt).not.toBeNull();
    });

    it('refuses instructors of other courses and other institutions', async () => {
      const data = await tenant();
      const courseId = await courseFor(data);
      const otherTenant = await tenant();

      const notAssigned = await http()
        .get(`/api/v1/courses/${courseId}/policy`)
        .set('Authorization', `Bearer ${data.other.token}`)
        .expect(403);
      expect(notAssigned.body.code).toBe('COURSE_NOT_ASSIGNED');

      await http()
        .get(`/api/v1/courses/${courseId}/policy`)
        .set('Authorization', `Bearer ${otherTenant.admin.token}`)
        .expect(404);
    });
  });
});
