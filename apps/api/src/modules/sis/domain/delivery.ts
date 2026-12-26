const MINUTE_MS = 60_000;
const MAX_DELAY_MS = 6 * 60 * MINUTE_MS;

/** A push that keeps failing is given up after this many attempts. */
export const MAX_ATTEMPTS = 20;

/** Delay before the next attempt: 1 min, doubling, at most 6 h (sis-integration §6). */
export function retryDelayMs(attempts: number): number {
  return Math.min(MINUTE_MS * 2 ** Math.max(0, attempts - 1), MAX_DELAY_MS);
}
