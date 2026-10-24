import type { EvidenceOutcome } from '../evidence.service.js';

export class EvidenceOutcomeResponse {
  eventId: string;
  /** Remove the item from the offline queue for every status (api-design §7.2). */
  status: 'ACCEPTED' | 'DUPLICATE' | 'EXCLUDED' | 'REJECTED';
  /** For EXCLUDED and REJECTED. */
  reason?: string;
  windowIndex?: number;
  recordStatus?:
    | 'PENDING'
    | 'VERIFIED'
    | 'REVIEW_REQUIRED'
    | 'MANUALLY_APPROVED'
    | 'REJECTED';
}

export class SubmitEvidenceResponse {
  results: EvidenceOutcomeResponse[];

  static from(results: EvidenceOutcome[]): SubmitEvidenceResponse {
    return { results };
  }
}
