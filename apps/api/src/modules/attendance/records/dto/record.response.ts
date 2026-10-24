import type {
  CourseAttendance,
  LiveView,
  RecordView,
} from '../records.service.js';
import type { RecordWithDetails } from '../../repositories/records.repository.js';

type Status =
  'PENDING' | 'VERIFIED' | 'REVIEW_REQUIRED' | 'MANUALLY_APPROVED' | 'REJECTED';

export class RecordResponse {
  recordId: string;
  sessionId: string;
  sessionStartsAt: Date | null;
  courseId: string;
  courseCode: string | null;
  studentUserId: string;
  studentName: string | null;
  memberNumber: string | null;
  status: Status;
  /** Windows with valid evidence (window-by-window summary, UC-09 step 2). */
  validWindows: number[];
  validWindowCount: number;
  evaluatedAt: Date | null;
  /** Send as If-Match when deciding. */
  version: number;

  static from({
    record,
    student,
    course,
    session,
  }: RecordView): RecordResponse {
    return {
      recordId: record.id,
      sessionId: record.sessionId,
      sessionStartsAt: session?.startsAt ?? null,
      courseId: record.courseId,
      courseCode: course?.code ?? null,
      studentUserId: record.studentUserId,
      studentName: student?.fullName ?? null,
      memberNumber: student?.memberNumber ?? null,
      status: record.status,
      validWindows: [
        ...new Set(record.evidence.map((e) => e.windowIndex)),
      ].sort((a, b) => a - b),
      validWindowCount: record.validWindowCount,
      evaluatedAt: record.evaluatedAt,
      version: record.version,
    };
  }
}

export class EvidenceSummaryResponse {
  windowIndex: number;
  source: 'PHYSICAL_MASTER' | 'MOBILE_MASTER' | 'QR_CODE' | 'NFC_TAG';
  status: 'VALID' | 'EXCLUDED';
  exclusionReason: string | null;
  /** Corrected for the phone's clock offset. */
  observedAt: Date;
}

export class ReviewResponse {
  decision: 'APPROVED' | 'REJECTED';
  reason: string;
  reviewerUserId: string;
  decidedAt: Date;
}

export class RecordDetailResponse extends RecordResponse {
  evidence: EvidenceSummaryResponse[];
  reviews: ReviewResponse[];

  static fromDetail(view: RecordView<RecordWithDetails>): RecordDetailResponse {
    const { record } = view;
    return {
      ...RecordResponse.from({
        ...view,
        record: {
          ...record,
          evidence: record.evidence.filter((e) => e.status === 'VALID'),
        },
      }),
      evidence: record.evidence.map((e) => ({
        windowIndex: e.windowIndex,
        source: e.source,
        status: e.status,
        exclusionReason: e.exclusionReason,
        observedAt: e.correctedObservedAt,
      })),
      reviews: record.reviews.map((r) => ({
        decision: r.decision,
        reason: r.reason,
        reviewerUserId: r.reviewerUserId,
        decidedAt: r.decidedAt,
      })),
    };
  }
}

export class RecordPageResponse {
  items: RecordResponse[];
  nextCursor: string | null;
}

export class StatusCountsResponse {
  PENDING?: number;
  VERIFIED?: number;
  REVIEW_REQUIRED?: number;
  MANUALLY_APPROVED?: number;
  REJECTED?: number;
}

export class LiveWindowResponse {
  index: number;
  startsAt: Date;
  endsAt: Date;
  /** Students with valid evidence in this window. */
  studentsWithEvidence: number;
}

export class SessionLiveResponse {
  sessionId: string;
  state: string;
  windows: LiveWindowResponse[];
  enrolled: number;
  records: StatusCountsResponse;

  static from(view: LiveView): SessionLiveResponse {
    return view;
  }
}

export class CourseAttendanceResponse {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  counts: StatusCountsResponse;
  /** (VERIFIED + MANUALLY_APPROVED) / decided records; null while nothing is decided. */
  attendanceRatio: number | null;

  static from({ course, counts }: CourseAttendance): CourseAttendanceResponse {
    const present = (counts.VERIFIED ?? 0) + (counts.MANUALLY_APPROVED ?? 0);
    const decided =
      present + (counts.REJECTED ?? 0) + (counts.REVIEW_REQUIRED ?? 0);
    return {
      courseId: course.id,
      courseCode: course.code,
      courseTitle: course.title,
      counts,
      attendanceRatio:
        decided > 0 ? Math.round((present / decided) * 1000) / 1000 : null,
    };
  }
}
