// What the instructor screens count and allow, apart from the components so
// it can be tested (rules.test.ts).

import type { AttendanceRecord, ClassSession } from '@/lib/api/queries';

/** Counted as present now (verified by evidence or approved by a person). */
export function countsPresent(status: AttendanceRecord['status']): boolean {
  return status === 'VERIFIED' || status === 'MANUALLY_APPROVED';
}

export type Presence = 'present' | 'open' | 'absent';

/**
 * Where a student stands in the class list. Records are evaluated when the
 * session ends, so during the lecture everybody is still PENDING: a student
 * whose phone was recorded in at least one window then counts as checked in.
 * After the end only the evaluated status counts.
 */
export function presence(record: Pick<AttendanceRecord, 'status' | 'validWindows'>, running: boolean): Presence {
  if (countsPresent(record.status)) return 'present';
  if (record.status === 'REJECTED') return 'absent';
  if (running && record.status === 'PENDING' && record.validWindows.length > 0) return 'present';
  return 'open';
}

export function tally(
  records: Pick<AttendanceRecord, 'status' | 'validWindows'>[],
  running: boolean,
): Record<Presence, number> {
  const out = { present: 0, open: 0, absent: 0 };
  for (const r of records) out[presence(r, running)] += 1;
  return out;
}

export function isRunning(session: Pick<ClassSession, 'state'>): boolean {
  return session.state === 'ACTIVE' || session.state === 'PAUSED';
}

/**
 * Whether this instructor's phone may be the Mobile Master of a running
 * session. Nobody is fixed when an administrator switched the session to
 * MOBILE (GET /sessions/{id}/plan then answers any instructor of the course);
 * otherwise only the operator broadcasts.
 */
export function canBroadcast(
  session: Pick<ClassSession, 'state' | 'masterType' | 'operatorUserId'>,
  userId: string | undefined,
): boolean {
  if (!isRunning(session) || session.masterType !== 'MOBILE' || !userId) return false;
  return session.operatorUserId === null || session.operatorUserId === userId;
}
