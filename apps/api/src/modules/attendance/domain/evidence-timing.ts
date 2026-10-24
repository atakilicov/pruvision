import type { ExclusionReason, WindowRef } from './evidence.js';

/** NFR-R3: the app keeps unsent evidence for 24 hours. */
export const MAX_EVIDENCE_AGE_MS = 24 * 3_600_000;
/** Tolerated difference after skew correction, e.g. network delay. */
export const MAX_CLOCK_AHEAD_MS = 2 * 60_000;

/**
 * The phone's clock may be wrong. `receivedAt − clientSentAt` estimates the
 * offset, which is applied to the observation time (api-design §7.2).
 */
export function correctObservedAt(
  observedAt: Date,
  clientSentAt: Date,
  receivedAt: Date,
): Date {
  return new Date(
    observedAt.getTime() + (receivedAt.getTime() - clientSentAt.getTime()),
  );
}

/** Why an observation cannot count for its window, or null when its timing is fine. */
export function timingProblem(
  observedAt: Date,
  receivedAt: Date,
  window: WindowRef,
  toleranceMinutes: number,
): ExclusionReason | null {
  if (observedAt.getTime() > receivedAt.getTime() + MAX_CLOCK_AHEAD_MS)
    return 'CLOCK_INVALID';
  if (receivedAt.getTime() - observedAt.getTime() > MAX_EVIDENCE_AGE_MS)
    return 'TOO_OLD';
  const tolerance = toleranceMinutes * 60_000;
  if (
    observedAt.getTime() < window.startsAt.getTime() - tolerance ||
    observedAt.getTime() > window.endsAt.getTime() + tolerance
  ) {
    return 'OUTSIDE_WINDOW';
  }
  return null;
}
