/** Published by the attendance module through the outbox. */
export const RECORDS_EVALUATED = 'attendance.RecordsEvaluated';
export const RECORD_REVIEWED = 'attendance.RecordReviewed';
export const EVIDENCE_ACCEPTED = 'attendance.EvidenceAccepted';

/** Records whose status changed in one evaluation (session end or late evidence). */
export interface RecordsEvaluatedEvent {
  sessionId: string;
  courseId: string;
  verifiedStudentIds: string[];
  reviewRequiredStudentIds: string[];
}

export interface RecordReviewedEvent {
  recordId: string;
  sessionId: string;
  courseId: string;
  studentUserId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason: string;
}

/** Valid evidence for a running session; drives the live counter on the Physical Master. */
export interface EvidenceAcceptedEvent {
  sessionId: string;
  courseId: string;
  windowIndex: number;
}
