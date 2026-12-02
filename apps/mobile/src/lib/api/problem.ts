/** RFC 9457 body returned by the API for every error (sdd/api-design.md §5). */
export interface Problem {
  status: number;
  code: string;
  title?: string;
  detail?: string;
  details?: Record<string, unknown>;
  errors?: { field: string; code: string; message: string }[];
}

export function toProblem(error: unknown, status: number): Problem {
  if (error && typeof error === 'object' && 'code' in error) return error as Problem;
  return { status, code: status >= 500 ? 'SERVER_ERROR' : 'REQUEST_FAILED' };
}

export class ApiError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.detail ?? problem.title ?? `${problem.status} ${problem.code}`);
    this.name = 'ApiError';
  }

  get code() {
    return this.problem.code;
  }

  /** No response at all: the phone is offline or the API is unreachable. */
  get isNetwork() {
    return this.problem.status === 0;
  }
}

export function isApiError(e: unknown, code?: string): e is ApiError {
  return e instanceof ApiError && (code === undefined || e.code === code);
}

// Messages for codes the app shows as they are; anything else uses the API's
// localised title (sent with Accept-Language).
const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Cannot reach PRUVISION. Check your connection and try again.',
  SERVER_ERROR: 'Something went wrong on our side. Try again in a moment.',
  INVALID_CREDENTIALS: 'The e-mail or password is incorrect.',
  ACCOUNT_LOCKED: 'Too many failed attempts. Try again in 15 minutes.',
  SESSION_TOO_EARLY: 'A session can be started from 15 minutes before its start time.',
  SESSION_VERSION_MISMATCH: 'This session was changed elsewhere. Pull to refresh and try again.',
  SESSION_CHANGED: 'This session was changed elsewhere. Pull to refresh and try again.',
  RECORD_NOT_REVIEWABLE: 'This record no longer needs a review: late evidence already decided it.',
  RECORD_VERSION_MISMATCH: 'This record was changed elsewhere. Open it again to see the latest state.',
  OUTSIDE_LIMITS: 'These values are outside the limits set by your institution.',
  RECORD_ALREADY_MARKED: 'The student already has this status.',
  ROOM_CONFLICT: 'Another session uses that room at this time.',
  NO_DEVICE_IN_ROOM: 'This room has no classroom device.',
  DEVICE_NOT_REPORTING: 'The classroom device is not reporting. Check that it has power and Wi-Fi, or use your phone instead.',
  NOT_SESSION_OPERATOR: 'Another instructor broadcasts this session from their phone.',
  NOT_A_MOBILE_SESSION: 'This session uses the classroom device, not your phone.',
  EXPORT_NOT_READY: 'The export is still being prepared.',
  EXPORT_EXPIRED: 'This export has expired. Create a new one.',
};

export function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    return MESSAGES[e.code] ?? e.problem.detail ?? e.problem.title ?? MESSAGES.SERVER_ERROR;
  }
  return e instanceof Error ? e.message : String(e);
}
