import type { Problem } from '@/lib/api/problem';

/** What the person can do about a failed sign-in (codes from the API, UC-01). */
export function signInMessage(problem: Problem): string {
  switch (problem.code) {
    case 'INVALID_CREDENTIALS':
      return 'E-mail or password is incorrect.';
    case 'ACCOUNT_LOCKED': {
      const until = problem.details?.lockedUntil;
      const time =
        typeof until === 'string'
          ? new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
          : null;
      return time
        ? `Too many failed attempts. You can try again at ${time}.`
        : 'Too many failed attempts. Try again in 15 minutes.';
    }
    case 'MEMBERSHIP_INACTIVE':
      return 'Your membership is not active. Contact your institution’s administrator.';
    case 'ACCOUNT_DISABLED':
      return 'This account is disabled.';
    case 'TOO_MANY_REQUESTS':
      return 'Too many sign-in attempts from this network. Wait a minute and try again.';
    case 'INVALID_SELECTION_TOKEN':
      return 'The institution choice expired. Sign in again.';
    default:
      return 'Sign-in failed. Check your connection and try again.';
  }
}

export const NOT_AN_ADMIN =
  'The web panel is for administrators. Instructors and students use the PRUVISION mobile app.';
