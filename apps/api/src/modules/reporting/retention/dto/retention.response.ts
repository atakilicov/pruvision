import type { RetentionRun } from '../../../../generated/prisma/client.js';

export class RetentionRunResponse {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  evidenceDeleted: number;
  recordsAnonymised: number;
  /** Records kept past the period because their review is still open (UC-17 4a). */
  postponed: number;
  error: string | null;

  static from(run: RetentionRun): RetentionRunResponse {
    return {
      id: run.id,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      evidenceDeleted: run.evidenceDeleted,
      recordsAnonymised: run.recordsAnonymised,
      postponed: run.postponed,
      error: run.error,
    };
  }
}
