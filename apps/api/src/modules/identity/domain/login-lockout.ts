/** UC-01 2a: five consecutive wrong passwords lock the account for 15 minutes. */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export interface LockoutState {
  failedLoginCount: number;
  lockedUntil: Date | null;
}

export const UNLOCKED: LockoutState = {
  failedLoginCount: 0,
  lockedUntil: null,
};

export function isLocked(state: LockoutState, now: Date): boolean {
  return state.lockedUntil !== null && state.lockedUntil > now;
}

/** State after a wrong password. The counter restarts once a lock is set. */
export function afterFailedLogin(state: LockoutState, now: Date): LockoutState {
  const failedLoginCount = state.failedLoginCount + 1;
  if (failedLoginCount < MAX_FAILED_LOGINS) {
    return { failedLoginCount, lockedUntil: null };
  }
  return {
    failedLoginCount: 0,
    lockedUntil: new Date(now.getTime() + LOCKOUT_MINUTES * 60_000),
  };
}
