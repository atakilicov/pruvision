// Sending one batch of queued evidence (NFR-R2). Kept apart from the collector
// so the rules can be tested without Bluetooth or SQLite.

import type { Schema } from '@pruvision/contracts';

import { ApiError } from '@/lib/api/problem';

type Item = Schema<'EvidenceItemDto'>;
type Outcome = Schema<'EvidenceOutcomeResponse'>;

/** The request as a whole was malformed or too large: one item may be the cause. */
const SPLIT = [400, 413, 422];
/** Nothing wrong with the items: sign-in, timeout, rate limit. Sent again later. */
const LATER = [401, 408, 429];

/**
 * Sends a batch with `post` and returns one outcome per item.
 * - Network errors, 5xx and the statuses above throw: the batch stays queued.
 * - A batch refused as malformed is sent again item by item, so one bad item
 *   cannot take up to 99 good ones with it.
 * - Any other refusal (and a single refused item) ends as REJECTED with the
 *   API's code, so it cannot block the queue.
 */
export async function upload<T extends Item>(items: T[], post: (items: T[]) => Promise<Outcome[]>): Promise<Outcome[]> {
  try {
    return await post(items);
  } catch (e) {
    const status = e instanceof ApiError ? e.problem.status : 0;
    if (status < 400 || status >= 500 || LATER.includes(status)) throw e;
    if (items.length > 1 && SPLIT.includes(status)) {
      const outcomes: Outcome[] = [];
      for (const item of items) outcomes.push(...(await upload([item], post)));
      return outcomes;
    }
    return items.map((i) => ({ eventId: i.eventId, status: 'REJECTED', reason: (e as ApiError).code }));
  }
}
