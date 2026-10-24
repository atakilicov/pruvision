import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../../shared/pagination/cursor-page.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { MemberDirectory, type MemberSummary } from '../../identity/index.js';
import {
  type CourseSummary,
  SchedulingFacade,
  type SessionSummary,
} from '../../scheduling/index.js';
import type { AttendanceStatus } from '../domain/evaluation.js';
import { EvidenceRepository } from '../repositories/evidence.repository.js';
import {
  RecordsRepository,
  type RecordWithDetails,
  type RecordWithWindows,
} from '../repositories/records.repository.js';

export interface RecordView<R = RecordWithWindows> {
  record: R;
  student?: MemberSummary;
  course?: CourseSummary;
  session?: SessionSummary;
}

export interface LiveView {
  sessionId: string;
  state: string;
  windows: {
    index: number;
    startsAt: Date;
    endsAt: Date;
    studentsWithEvidence: number;
  }[];
  enrolled: number;
  records: Partial<Record<AttendanceStatus, number>>;
}

export interface CourseAttendance {
  course: CourseSummary;
  counts: Partial<Record<AttendanceStatus, number>>;
}

/** Read side of attendance for instructors (I03–I06) and students (S05, S06). */
@Injectable()
export class RecordsService {
  constructor(
    private readonly records: RecordsRepository,
    private readonly evidence: EvidenceRepository,
    private readonly scheduling: SchedulingFacade,
    private readonly members: MemberDirectory,
    private readonly tenant: TenantContext,
  ) {}

  async sessionRecords(
    sessionId: string,
    status?: AttendanceStatus,
  ): Promise<RecordView[]> {
    await this.requireManagedSession(sessionId);
    const rows = await this.records.findForSession(
      this.tenant.institutionId,
      sessionId,
      status && [status],
    );
    return this.views(rows);
  }

  /** UC-06 step 5: live counts while the session runs. */
  async live(sessionId: string): Promise<LiveView> {
    const institutionId = this.tenant.institutionId;
    const session = await this.requireManagedSession(sessionId);
    const [observations, counts, enrolled] = await Promise.all([
      this.evidence.validObservations(institutionId, sessionId),
      this.records.statusCountsForSession(institutionId, sessionId),
      this.scheduling.enrolledStudentIds(session.courseId),
    ]);
    return {
      sessionId,
      state: session.state,
      windows: session.windows.map((w) => ({
        index: w.index,
        startsAt: w.startsAt,
        endsAt: w.endsAt,
        studentsWithEvidence: new Set(
          observations
            .filter((o) => o.windowIndex === w.index)
            .map((o) => o.studentUserId),
        ).size,
      })),
      enrolled: enrolled.length,
      records: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    };
  }

  async recordDetail(recordId: string): Promise<RecordView<RecordWithDetails>> {
    const record = await this.records.findById(
      this.tenant.institutionId,
      recordId,
    );
    if (!record) throw recordNotFound(recordId);
    await this.scheduling.assertCanManageCourse(record.courseId);
    return (await this.views([record]))[0];
  }

  /** UC-05 step 2: per course, how the student's records were decided. */
  async myCourses(termId?: string): Promise<CourseAttendance[]> {
    const institutionId = this.tenant.institutionId;
    const counts = await this.records.statusCountsForStudent(
      institutionId,
      this.tenant.user.userId,
    );
    const courses = await this.scheduling.courseSummaries(
      institutionId,
      counts.map((c) => c.courseId),
    );
    const byCourse = new Map<string, CourseAttendance>();
    for (const row of counts) {
      const course = courses.get(row.courseId);
      if (!course || (termId && course.termId !== termId)) continue;
      const entry = byCourse.get(course.id) ?? { course, counts: {} };
      entry.counts[row.status] = row._count._all;
      byCourse.set(course.id, entry);
    }
    return [...byCourse.values()].sort((a, b) =>
      a.course.code.localeCompare(b.course.code),
    );
  }

  async myRecords(filter: {
    courseId?: string;
    limit: number;
    cursor?: string;
  }): Promise<CursorPage<RecordView>> {
    const rows = await this.records.findForStudent(
      this.tenant.institutionId,
      this.tenant.user.userId,
      filter,
    );
    const page = toCursorPage(rows, filter.limit);
    return { items: await this.views(page.items), nextCursor: page.nextCursor };
  }

  /** UC-05 step 4: only the student's own record. */
  async myRecord(recordId: string): Promise<RecordView<RecordWithDetails>> {
    const record = await this.records.findById(
      this.tenant.institutionId,
      recordId,
    );
    if (!record || record.studentUserId !== this.tenant.user.userId)
      throw recordNotFound(recordId);
    return (await this.views([record]))[0];
  }

  private async requireManagedSession(sessionId: string) {
    const session = await this.scheduling.sessionContext(
      this.tenant.institutionId,
      sessionId,
    );
    if (!session)
      throw DomainError.notFound('SESSION_NOT_FOUND', 'Session not found', {
        sessionId,
      });
    await this.scheduling.assertCanManageCourse(session.courseId);
    return session;
  }

  /** Adds student, course and session details for display. */
  async views<R extends RecordWithWindows | RecordWithDetails>(
    rows: R[],
  ): Promise<RecordView<R>[]> {
    const institutionId = this.tenant.institutionId;
    const [students, courses, sessions] = await Promise.all([
      this.members.findMembers(
        institutionId,
        rows.map((r) => r.studentUserId),
      ),
      this.scheduling.courseSummaries(
        institutionId,
        rows.map((r) => r.courseId),
      ),
      this.scheduling.sessionSummaries(
        institutionId,
        rows.map((r) => r.sessionId),
      ),
    ]);
    return rows.map((record) => ({
      record,
      student: students.get(record.studentUserId),
      course: courses.get(record.courseId),
      session: sessions.get(record.sessionId),
    }));
  }
}

function recordNotFound(recordId: string): DomainError {
  return DomainError.notFound(
    'RECORD_NOT_FOUND',
    'Attendance record not found',
    { recordId },
  );
}
