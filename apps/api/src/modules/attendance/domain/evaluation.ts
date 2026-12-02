import { DomainError } from '../../../shared/errors/domain-error.js';

export type AttendanceStatus =
  'PENDING' | 'VERIFIED' | 'REVIEW_REQUIRED' | 'MANUALLY_APPROVED' | 'REJECTED';

export type ReviewDecision = 'APPROVED' | 'REJECTED';

export interface EvaluationInput {
  /** From the session's policy snapshot. */
  requiredCount: number;
  /** Windows that were actually held (an early end drops some). */
  heldWindows: number[];
  /** Window indexes with at least one valid evidence item. */
  validWindows: number[];
}

export interface Evaluation {
  outcome: 'VERIFIED' | 'REVIEW_REQUIRED';
  validWindowCount: number;
  requiredCount: number;
}

/**
 * The rule engine (FR-06). It never decides "absent": missing evidence means
 * REVIEW_REQUIRED (NFR-R1). If a session ended early, the required count is
 * capped by the windows held; with no window held nobody is verified.
 */
export function evaluate(input: EvaluationInput): Evaluation {
  const held = new Set(input.heldWindows);
  const validWindowCount = new Set(
    input.validWindows.filter((w) => held.has(w)),
  ).size;
  const requiredCount = Math.min(input.requiredCount, held.size);
  return {
    outcome:
      requiredCount > 0 && validWindowCount >= requiredCount
        ? 'VERIFIED'
        : 'REVIEW_REQUIRED',
    validWindowCount,
    requiredCount,
  };
}

/** Fig. 11: PENDING takes the result; late evidence can lift REVIEW_REQUIRED to VERIFIED, never lower. */
export function statusAfterEvaluation(
  current: AttendanceStatus,
  outcome: Evaluation['outcome'],
): AttendanceStatus {
  if (current === 'PENDING') return outcome;
  if (current === 'REVIEW_REQUIRED' && outcome === 'VERIFIED')
    return 'VERIFIED';
  return current;
}

/** Fig. 11: only REVIEW_REQUIRED records get a manual decision (UC-09). */
export function statusAfterReview(
  current: AttendanceStatus,
  decision: ReviewDecision,
): AttendanceStatus {
  if (current !== 'REVIEW_REQUIRED') {
    throw DomainError.conflict(
      'RECORD_NOT_REVIEWABLE',
      'Only records that require review can be decided',
      {
        status: current,
      },
    );
  }
  return decision === 'APPROVED' ? 'MANUALLY_APPROVED' : 'REJECTED';
}

/**
 * The instructor marks a student by hand at any time after the start, e.g.
 * present without a working phone, or absent although the phone was in the
 * room. Overrides the rule engine and earlier decisions; it is a review
 * decision like UC-09 and audited the same way. Late evidence never changes
 * the result afterwards (statusAfterEvaluation keeps manual statuses).
 */
export function statusAfterMark(
  current: AttendanceStatus,
  decision: ReviewDecision,
): AttendanceStatus {
  const next = decision === 'APPROVED' ? 'MANUALLY_APPROVED' : 'REJECTED';
  const alreadyPresent =
    decision === 'APPROVED' &&
    (current === 'VERIFIED' || current === 'MANUALLY_APPROVED');
  if (alreadyPresent || current === next) {
    throw DomainError.conflict(
      'RECORD_ALREADY_MARKED',
      decision === 'APPROVED'
        ? 'The student already counts as present'
        : 'The student already counts as absent',
      { status: current },
    );
  }
  return next;
}
