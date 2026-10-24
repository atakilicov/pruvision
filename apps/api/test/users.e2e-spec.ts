import request from 'supertest';
import { Fixtures, PASSWORD } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';

describe('Users API (e2e, UC-11)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  async function signIn(email: string, password = PASSWORD): Promise<string> {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.tokens.accessToken;
  }

  beforeAll(async () => {
    t = await createTestApp();
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  it('invites a new person who then activates the account', async () => {
    const inst = await fx.institution('Alpha University');
    const admin = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const adminToken = await signIn(admin.email);
    const email = `new-${Date.now()}@test.local`;
    fx.track(email);

    const invited = await http()
      .post('/api/v1/users/invitations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: email.toUpperCase(),
        fullName: 'Zeynep Arslan',
        roles: ['STUDENT'],
        memberNumber: '22COMP1003',
      })
      .expect(201);
    expect(invited.body).toMatchObject({
      email,
      status: 'INVITED',
      roles: ['STUDENT'],
      phone: null,
    });
    expect(t.mailbox.lastTo(email)?.subject).toContain('Alpha University');

    const token = t.mailbox.tokenFor(email);
    const weak = await http()
      .post(`/api/v1/auth/invitations/${token}/accept`)
      .send({ password: 'zeynep' })
      .expect(422);
    expect(weak.body.code).toBe('PASSWORD_TOO_WEAK');

    await http()
      .post(`/api/v1/auth/invitations/${token}/accept`)
      .send({ password: 'Welcome-2026' })
      .expect(204);
    await http()
      .post(`/api/v1/auth/invitations/${token}/accept`)
      .send({ password: 'Welcome-2026' })
      .expect(422);
    await signIn(email, 'Welcome-2026');

    const duplicate = await http()
      .post('/api/v1/users/invitations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email, fullName: 'Zeynep Arslan', roles: ['STUDENT'] })
      .expect(409);
    expect(duplicate.body.code).toBe('ALREADY_MEMBER');
  });

  it('adds an existing account as a new membership instead of a new account (UC-11 4b)', async () => {
    const a = await fx.institution('Alpha University');
    const b = await fx.institution('Beta University');
    const admin = await fx.user({
      memberships: [{ institutionId: b.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const existing = await fx.user({
      memberships: [{ institutionId: a.id, roles: ['INSTRUCTOR'] }],
    });

    const res = await http()
      .post('/api/v1/users/invitations')
      .set('Authorization', `Bearer ${await signIn(admin.email)}`)
      .send({
        email: existing.email,
        fullName: 'ignored',
        roles: ['INSTRUCTOR'],
      })
      .expect(201);

    expect(res.body).toMatchObject({ userId: existing.id, status: 'ACTIVE' });
    expect(t.mailbox.lastTo(existing.email)?.subject).toContain(
      'Beta University',
    );
    expect(
      await t.prisma.userAccount.count({ where: { email: existing.email } }),
    ).toBe(1);
  });

  it('protects the last active admin and audits role changes (UC-11 4a, NFR-S5)', async () => {
    const inst = await fx.institution();
    const admin = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const adminToken = await signIn(admin.email);

    const lastAdmin = await http()
      .put(`/api/v1/users/${admin.id}/roles`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roles: ['INSTRUCTOR'] })
      .expect(409);
    expect(lastAdmin.body.code).toBe('LAST_ADMIN');
    await http()
      .post(`/api/v1/users/${admin.id}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const second = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
    });
    await http()
      .put(`/api/v1/users/${second.id}/roles`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roles: ['STUDENT', 'INSTITUTION_ADMIN'] })
      .expect(200);
    await http()
      .put(`/api/v1/users/${admin.id}/roles`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roles: ['INSTRUCTOR'] })
      .expect(200);

    const audit = await t.prisma.auditEntry.findMany({
      where: { institutionId: inst.id, action: 'ROLES_CHANGED' },
      orderBy: { occurredAt: 'asc' },
    });
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({
      actorId: admin.id,
      entityId: second.id,
      data: { from: ['STUDENT'], to: ['STUDENT', 'INSTITUTION_ADMIN'] },
    });
    expect(audit[0].traceId).toBeTruthy();
  });

  it('deactivates a member, which ends their sessions', async () => {
    const inst = await fx.institution();
    const admin = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const student = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
    });
    const studentLogin = await http()
      .post('/api/v1/auth/login')
      .send({ email: student.email, password: PASSWORD });

    const res = await http()
      .post(`/api/v1/users/${student.id}/deactivate`)
      .set('Authorization', `Bearer ${await signIn(admin.email)}`)
      .expect(200);

    expect(res.body.status).toBe('INACTIVE');
    await http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: studentLogin.body.tokens.refreshToken })
      .expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: student.email, password: PASSWORD })
      .expect(403);
  });

  it('lets an admin reset a student phone binding', async () => {
    const inst = await fx.institution();
    const admin = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const student = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
    });
    const phone = { installationId: 'install-lost-phone', platform: 'IOS' };
    await http()
      .post('/api/v1/auth/login')
      .send({ email: student.email, password: PASSWORD, ...phone })
      .expect(200);
    const adminToken = await signIn(admin.email);

    const listed = await http()
      .get(`/api/v1/users?role=STUDENT&q=${encodeURIComponent(student.email)}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0].phone.platform).toBe('IOS');

    await http()
      .delete(`/api/v1/users/${student.id}/device-binding`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);
    await http()
      .delete(`/api/v1/users/${student.id}/device-binding`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
    await http()
      .post('/api/v1/auth/login')
      .send({
        email: student.email,
        password: PASSWORD,
        installationId: 'install-new-phone',
        platform: 'ANDROID',
      })
      .expect(200);
  });

  it('isolates tenants and requires the admin role (NFR-S4)', async () => {
    const a = await fx.institution();
    const b = await fx.institution();
    const adminB = await fx.user({
      memberships: [{ institutionId: b.id, roles: ['INSTITUTION_ADMIN'] }],
    });
    const studentA = await fx.user({
      memberships: [{ institutionId: a.id, roles: ['STUDENT'] }],
    });
    const tokenB = await signIn(adminB.email);

    await http()
      .get(`/api/v1/users/${studentA.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await http()
      .put(`/api/v1/users/${studentA.id}/roles`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ roles: ['INSTITUTION_ADMIN'] })
      .expect(404);
    const listB = await http()
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(listB.body.items.map((u: { userId: string }) => u.userId)).toEqual([
      adminB.id,
    ]);

    const studentToken = await signIn(studentA.email);
    const forbidden = await http()
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);
    expect(forbidden.body.code).toBe('INSUFFICIENT_ROLE');
  });
});
