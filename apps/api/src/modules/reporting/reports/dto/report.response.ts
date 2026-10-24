import type {
  AttendanceTally,
  StatusCounts,
} from '../../domain/attendance-tally.js';
import type {
  CourseLine,
  CourseReport,
  InstitutionReport,
  StudentLine,
} from '../report-builder.js';

export class StatusCountsResponse {
  PENDING: number;
  VERIFIED: number;
  REVIEW_REQUIRED: number;
  MANUALLY_APPROVED: number;
  REJECTED: number;

  static from(counts: StatusCounts): StatusCountsResponse {
    return {
      PENDING: counts.PENDING ?? 0,
      VERIFIED: counts.VERIFIED ?? 0,
      REVIEW_REQUIRED: counts.REVIEW_REQUIRED ?? 0,
      MANUALLY_APPROVED: counts.MANUALLY_APPROVED ?? 0,
      REJECTED: counts.REJECTED ?? 0,
    };
  }
}

export class TallyResponse {
  /** Verified or manually approved. */
  attended: number;
  /** Rejected after review. */
  absent: number;
  /** Pending or waiting for review; not counted in the ratio. */
  open: number;
  /** attended / (attended + absent), 0–1; null while nothing is decided. */
  ratio: number | null;

  static from(tally: AttendanceTally): TallyResponse {
    return {
      ...tally,
      ratio: tally.ratio === null ? null : Math.round(tally.ratio * 1e4) / 1e4,
    };
  }
}

export class ReportCourseResponse {
  id: string;
  code: string;
  title: string;
  termId: string;
  department: string | null;
}

export class ReportSessionResponse {
  id: string;
  startsAt: Date;
  endsAt: Date;
  state: string;
  counts: StatusCountsResponse;
}

export class ReportStudentResponse {
  userId: string;
  fullName: string;
  memberNumber: string | null;
  tally: TallyResponse;
  /** UC-10 2a: ratio below the institution's minimum. */
  belowThreshold: boolean;

  static from(line: StudentLine): ReportStudentResponse {
    return { ...line, tally: TallyResponse.from(line.tally) };
  }
}

export class CourseReportResponse {
  course: ReportCourseResponse;
  from: Date | null;
  to: Date | null;
  minAttendanceRatio: number;
  sessions: ReportSessionResponse[];
  students: ReportStudentResponse[];
  totals: TallyResponse;

  static from(report: CourseReport): CourseReportResponse {
    return {
      course: report.course,
      from: report.filter.from ?? null,
      to: report.filter.to ?? null,
      minAttendanceRatio: report.minAttendanceRatio,
      sessions: report.sessions.map((s) => ({
        id: s.id,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        state: s.state,
        counts: StatusCountsResponse.from(s.counts),
      })),
      students: report.students.map(ReportStudentResponse.from),
      totals: TallyResponse.from(report.totals),
    };
  }
}

export class CourseLineResponse {
  course: ReportCourseResponse;
  sessionsHeld: number;
  counts: StatusCountsResponse;
  tally: TallyResponse;
  students: number;
  studentsBelowThreshold: number;

  static from(line: CourseLine): CourseLineResponse {
    return {
      course: line.course,
      sessionsHeld: line.sessionsHeld,
      counts: StatusCountsResponse.from(line.counts),
      tally: TallyResponse.from(line.tally),
      students: line.students,
      studentsBelowThreshold: line.studentsBelowThreshold,
    };
  }
}

export class InstitutionTotalsResponse {
  sessionsHeld: number;
  tally: TallyResponse;
  studentsBelowThreshold: number;
}

export class InstitutionReportResponse {
  termId: string | null;
  department: string | null;
  courseId: string | null;
  minAttendanceRatio: number;
  courses: CourseLineResponse[];
  totals: InstitutionTotalsResponse;

  static from(report: InstitutionReport): InstitutionReportResponse {
    return {
      termId: report.filter.termId ?? null,
      department: report.filter.department ?? null,
      courseId: report.filter.courseId ?? null,
      minAttendanceRatio: report.minAttendanceRatio,
      courses: report.courses.map(CourseLineResponse.from),
      totals: {
        ...report.totals,
        tally: TallyResponse.from(report.totals.tally),
      },
    };
  }
}
