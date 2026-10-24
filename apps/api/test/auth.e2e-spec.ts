import request from 'supertest';
import { Fixtures, PASSWORD } from './support/fixtures.js';
import { createTestApp, TestApp } from './support/test-app.js';

describe('Auth API (e2e, UC-01, NFR-S2)', () => {
  let t: TestApp;
  let fx: Fixtures;
  const http = () => request(t.app.getHttpServer());

  const login = (email: string, body: Record<string, unknown> = {}) =>
    http()
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD, ...body });

  const me = (accessToken: string) =>
    http().get('/api/v1/me').set('Authorization', `Bearer ${accessToken}`);

  beforeAll(async () => {
    t = await createTestApp();
    fx = new Fixtures(t.prisma);
  });

  afterAll(async () => {
    await fx.cleanUp();
    await t.app.close();
  });

  describe('sign-in', () => {
    it('signs a single-membership user straight into the institution', async () => {
      const inst = await fx.institution('Alpha University');
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['INSTRUCTOR'] }],
      });

      const res = await login(user.email).expect(200);

      expect(res.body.status).toBe('AUTHENTICATED');
      expect(res.body.tokens.tokenType).toBe('Bearer');
      const profile = await me(res.body.tokens.accessToken).expect(200);
      expect(profile.body).toMatchObject({
        email: user.email,
        institution: { id: inst.id, name: 'Alpha University' },
        roles: ['INSTRUCTOR'],
        platformRoles: [],
      });
    });

    it('answers wrong passwords and unknown e-mails the same way', async () => {
      const inst = await fx.institution();
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });

      const wrong = await login(user.email, {
        password: 'Wrong-password-1',
      }).expect(401);
      const unknown = await login('nobody@test.local').expect(401);

      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('locks the account after five wrong passwords (UC-01 2a)', async () => {
      const inst = await fx.institution();
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });

      for (let i = 0; i < 4; i++) {
        await login(user.email, { password: 'Wrong-password-1' }).expect(401);
      }
      const fifth = await login(user.email, {
        password: 'Wrong-password-1',
      }).expect(401);
      expect(fifth.body.code).toBe('ACCOUNT_LOCKED');
      expect(fifth.body.details.lockedUntil).toBeDefined();

      const correct = await login(user.email).expect(401);
      expect(correct.body.code).toBe('ACCOUNT_LOCKED');
    });

    it('refuses users whose only institution is suspended (UC-19 2a)', async () => {
      const inst = await fx.institution('Suspended University', 'SUSPENDED');
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });

      const res = await login(user.email).expect(403);
      expect(res.body.code).toBe('MEMBERSHIP_INACTIVE');
    });

    it('lets a member of several institutions choose one (UC-01 step 3)', async () => {
      const a = await fx.institution('Alpha University');
      const b = await fx.institution('Beta University');
      const other = await fx.institution('Gamma University');
      const user = await fx.user({
        memberships: [
          { institutionId: a.id, roles: ['INSTRUCTOR'] },
          { institutionId: b.id, roles: ['STUDENT', 'INSTRUCTOR'] },
        ],
      });

      const res = await login(user.email).expect(200);
      expect(res.body.status).toBe('CONTEXT_SELECTION_REQUIRED');
      expect(
        res.body.contexts
          .map((c: { institutionName: string }) => c.institutionName)
          .sort(),
      ).toEqual(['Alpha University', 'Beta University']);
      const { selectionToken } = res.body;

      // A selection token is not an access token.
      await me(selectionToken).expect(401);

      const denied = await http()
        .post('/api/v1/auth/select-context')
        .send({ selectionToken, scope: 'INSTITUTION', institutionId: other.id })
        .expect(403);
      expect(denied.body.code).toBe('CONTEXT_NOT_AVAILABLE');

      const chosen = await http()
        .post('/api/v1/auth/select-context')
        .send({ selectionToken, scope: 'INSTITUTION', institutionId: b.id })
        .expect(200);
      const profile = await me(chosen.body.accessToken).expect(200);
      expect(profile.body.institution.id).toBe(b.id);
      expect(profile.body.roles.sort()).toEqual(['INSTRUCTOR', 'STUDENT']);

      const switched = await http()
        .post('/api/v1/auth/switch-context')
        .send({
          refreshToken: chosen.body.refreshToken,
          scope: 'INSTITUTION',
          institutionId: a.id,
        })
        .expect(200);
      expect((await me(switched.body.accessToken)).body.institution.id).toBe(
        a.id,
      );
    });

    it('offers the platform scope to platform administrators', async () => {
      const user = await fx.user({ platformRoles: ['SUPERADMIN'] });

      const res = await login(user.email).expect(200);

      const profile = await me(res.body.tokens.accessToken).expect(200);
      expect(profile.body).toMatchObject({
        institution: null,
        platformRoles: ['SUPERADMIN'],
      });
    });
  });

  describe('refresh tokens', () => {
    it('rotates tokens and ends the family when a used token comes back', async () => {
      const inst = await fx.institution();
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['INSTRUCTOR'] }],
      });
      const first = (await login(user.email).expect(200)).body.tokens;

      const second = (
        await http()
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: first.refreshToken })
          .expect(200)
      ).body;
      expect(second.refreshToken).not.toBe(first.refreshToken);

      const reused = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(401);
      expect(reused.body.code).toBe('REFRESH_TOKEN_REUSED');

      // The legitimate newer token is revoked too.
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: second.refreshToken })
        .expect(401);
    });

    it('ends the session on logout', async () => {
      const inst = await fx.institution();
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['INSTRUCTOR'] }],
      });
      const tokens = (await login(user.email).expect(200)).body.tokens;

      await http()
        .post('/api/v1/auth/logout')
        .send({ refreshToken: tokens.refreshToken })
        .expect(204);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(401);
    });

    it('stops refreshing when the membership is deactivated', async () => {
      const inst = await fx.institution();
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });
      const tokens = (await login(user.email).expect(200)).body.tokens;

      await t.prisma.membership.updateMany({
        where: { userId: user.id },
        data: { status: 'INACTIVE' },
      });

      const res = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(403);
      expect(res.body.code).toBe('CONTEXT_NOT_AVAILABLE');
    });
  });

  describe('phone binding (NFR-S2)', () => {
    const phoneA = {
      installationId: 'install-phone-a',
      platform: 'ANDROID',
      deviceModel: 'Pixel 8',
    };
    const phoneB = { installationId: 'install-phone-b', platform: 'IOS' };

    it('binds the first phone, refuses a second one and re-binds after re-authentication', async () => {
      const inst = await fx.institution();
      const student = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });

      const onA = (await login(student.email, phoneA).expect(200)).body.tokens;
      expect((await me(onA.accessToken)).body.phoneBound).toBe(true);
      await login(student.email, phoneA).expect(200);

      const conflict = await login(student.email, phoneB).expect(409);
      expect(conflict.body.code).toBe('DEVICE_BINDING_CONFLICT');
      expect(conflict.body.details.boundPlatform).toBe('ANDROID');

      await login(student.email, { ...phoneB, rebindDevice: true }).expect(200);

      // Sessions of the old phone end with the old binding.
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: onA.refreshToken })
        .expect(401);
      const audit = await t.prisma.auditEntry.findMany({
        where: { actorId: student.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(audit.map((e) => e.action)).toEqual([
        'DEVICE_BOUND',
        'DEVICE_REBOUND',
      ]);
    });

    it('does not bind instructors or web sign-ins', async () => {
      const inst = await fx.institution();
      const instructor = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['INSTRUCTOR'] }],
      });
      const student = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });

      const instructorTokens = (
        await login(instructor.email, phoneA).expect(200)
      ).body.tokens;
      const webTokens = (await login(student.email).expect(200)).body.tokens;

      expect((await me(instructorTokens.accessToken)).body.phoneBound).toBe(
        false,
      );
      expect((await me(webTokens.accessToken)).body.phoneBound).toBe(false);
    });
  });

  describe('password reset (UC-01 1a)', () => {
    it('resets the password with the e-mailed link, once', async () => {
      const inst = await fx.institution();
      const user = await fx.user({
        memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
      });
      const oldTokens = (await login(user.email).expect(200)).body.tokens;

      await http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'nobody@test.local' })
        .expect(202);
      await http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: user.email.toUpperCase() })
        .expect(202);
      const token = t.mailbox.tokenFor(user.email);

      const weak = await http()
        .post('/api/v1/auth/password/reset')
        .send({ token, newPassword: 'short' })
        .expect(422);
      expect(weak.body.code).toBe('PASSWORD_TOO_WEAK');

      await http()
        .post('/api/v1/auth/password/reset')
        .send({ token, newPassword: 'New-password-2026' })
        .expect(204);
      const again = await http()
        .post('/api/v1/auth/password/reset')
        .send({ token, newPassword: 'Another-password-2026' })
        .expect(422);
      expect(again.body.code).toBe('RESET_TOKEN_INVALID');

      await login(user.email).expect(401);
      await login(user.email, { password: 'New-password-2026' }).expect(200);
      // Existing sessions are ended.
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: oldTokens.refreshToken })
        .expect(401);
    });
  });

  it('updates the own profile', async () => {
    const inst = await fx.institution();
    const user = await fx.user({
      memberships: [{ institutionId: inst.id, roles: ['STUDENT'] }],
    });
    const { accessToken } = (await login(user.email).expect(200)).body.tokens;

    const res = await http()
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ locale: 'EN', fullName: 'Elif Demir' })
      .expect(200);

    expect(res.body).toMatchObject({ locale: 'EN', fullName: 'Elif Demir' });
  });
});
