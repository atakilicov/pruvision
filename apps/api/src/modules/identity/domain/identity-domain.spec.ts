import { decideBinding } from './device-binding.js';
import {
  availableContexts,
  findContext,
  MembershipCandidate,
} from './login-context.js';
import {
  afterFailedLogin,
  isLocked,
  MAX_FAILED_LOGINS,
  UNLOCKED,
} from './login-lockout.js';
import {
  assertAcceptablePassword,
  passwordProblems,
} from './password-policy.js';

const NOW = new Date('2026-11-12T09:00:00Z');

describe('login lockout (UC-01 2a)', () => {
  it('locks for 15 minutes on the fifth consecutive failure', () => {
    let state = UNLOCKED;
    for (let i = 1; i < MAX_FAILED_LOGINS; i++) {
      state = afterFailedLogin(state, NOW);
      expect(isLocked(state, NOW)).toBe(false);
    }
    state = afterFailedLogin(state, NOW);

    expect(state.lockedUntil).toEqual(new Date('2026-11-12T09:15:00Z'));
    expect(isLocked(state, new Date('2026-11-12T09:14:59Z'))).toBe(true);
    expect(isLocked(state, new Date('2026-11-12T09:15:00Z'))).toBe(false);
  });

  it('restarts counting after a lock', () => {
    const locked = { failedLoginCount: 0, lockedUntil: NOW };
    expect(afterFailedLogin(locked, NOW).failedLoginCount).toBe(1);
  });
});

describe('device binding (NFR-S2)', () => {
  const bound = { id: 'b1', installationId: 'phone-1' };

  it('binds the first phone and keeps the same phone', () => {
    expect(decideBinding(null, 'phone-1', false)).toEqual({ action: 'BIND' });
    expect(decideBinding(bound, 'phone-1', false)).toEqual({
      action: 'KEEP',
      bindingId: 'b1',
    });
  });

  it('refuses another phone unless re-binding is requested', () => {
    expect(decideBinding(bound, 'phone-2', false)).toEqual({
      action: 'CONFLICT',
    });
    expect(decideBinding(bound, 'phone-2', true)).toEqual({
      action: 'REBIND',
      previousBindingId: 'b1',
    });
  });
});

describe('login contexts (UC-01)', () => {
  const membership = (
    overrides: Partial<MembershipCandidate>,
  ): MembershipCandidate => ({
    membershipId: 'm1',
    institutionId: 'i1',
    institutionName: 'Demo',
    institutionActive: true,
    membershipActive: true,
    roles: ['STUDENT'],
    ...overrides,
  });

  it('offers active memberships of active institutions and the platform scope', () => {
    const contexts = availableContexts(
      [
        membership({}),
        membership({
          membershipId: 'm2',
          institutionId: 'i2',
          membershipActive: false,
        }),
        membership({
          membershipId: 'm3',
          institutionId: 'i3',
          institutionActive: false,
        }),
      ],
      ['SUPERADMIN'],
    );

    expect(contexts.map((c) => c.scope)).toEqual(['INSTITUTION', 'PLATFORM']);
    expect(
      findContext(contexts, { scope: 'INSTITUTION', institutionId: 'i1' }),
    ).toBeDefined();
    expect(
      findContext(contexts, { scope: 'INSTITUTION', institutionId: 'i2' }),
    ).toBeUndefined();
    expect(findContext(contexts, { scope: 'PLATFORM' })).toBeDefined();
  });
});

describe('password policy', () => {
  it('accepts a long password with letters and digits', () => {
    expect(passwordProblems('Pruvision2026', 'elif@demo.edu.tr')).toEqual([]);
  });

  it('lists every problem', () => {
    expect(passwordProblems('elif', 'elif@demo.edu.tr')).toEqual([
      'TOO_SHORT',
      'MISSING_DIGIT',
      'CONTAINS_EMAIL_NAME',
    ]);
  });

  it('throws PASSWORD_TOO_WEAK as an INVALID domain error', () => {
    expect(() => assertAcceptablePassword('short1', 'a@b.c')).toThrowError(
      expect.objectContaining({ kind: 'INVALID', code: 'PASSWORD_TOO_WEAK' }),
    );
  });
});
