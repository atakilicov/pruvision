import { Injectable } from '@nestjs/common';
import type {
  AttendanceStatus,
  Prisma,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

const WITH_VALID_WINDOWS = {
  evidence: { where: { status: 'VALID' }, select: { windowIndex: true } },
} satisfies Prisma.AttendanceRecordInclude;

const WITH_DETAILS = {
  evidence: { orderBy: { correctedObservedAt: 'asc' } },
  reviews: { orderBy: { decidedAt: 'asc' } },
} satisfies Prisma.AttendanceRecordInclude;

export type RecordWithWindows = Prisma.AttendanceRecordGetPayload<{
  include: typeof WITH_VALID_WINDOWS;
}>;
export type RecordWithDetails = Prisma.AttendanceRecordGetPayload<{
  include: typeof WITH_DETAILS;
}>;

/** Every method is scoped by institution. */
@Injectable()
export class RecordsRepository {
  constructor(private readonly db: Database) {}

  /** One record per student; existing records are left unchanged. */
  async ensureFor(
    institutionId: string,
    sessionId: string,
    courseId: string,
    studentUserIds: string[],
  ): Promise<void> {
    if (studentUserIds.length === 0) return;
    await this.db.client.attendanceRecord.createMany({
      data: studentUserIds.map((studentUserId) => ({
        institutionId,
        sessionId,
        courseId,
        studentUserId,
      })),
      skipDuplicates: true,
    });
  }

  findOrCreate(
    institutionId: string,
    sessionId: string,
    courseId: string,
    studentUserId: string,
  ) {
    return this.db.client.attendanceRecord.upsert({
      where: { sessionId_studentUserId: { sessionId, studentUserId } },
      create: { institutionId, sessionId, courseId, studentUserId },
      update: {},
      include: WITH_VALID_WINDOWS,
    });
  }

  findById(
    institutionId: string,
    id: string,
  ): Promise<RecordWithDetails | null> {
    return this.db.client.attendanceRecord.findFirst({
      where: { id, institutionId },
      include: WITH_DETAILS,
    });
  }

  findWithWindows(
    institutionId: string,
    id: string,
  ): Promise<RecordWithWindows | null> {
    return this.db.client.attendanceRecord.findFirst({
      where: { id, institutionId },
      include: WITH_VALID_WINDOWS,
    });
  }

  findForSession(
    institutionId: string,
    sessionId: string,
    statuses?: AttendanceStatus[],
  ): Promise<RecordWithWindows[]> {
    return this.db.client.attendanceRecord.findMany({
      where: {
        institutionId,
        sessionId,
        ...(statuses && { status: { in: statuses } }),
      },
      include: WITH_VALID_WINDOWS,
      orderBy: { id: 'asc' },
    });
  }

  /** Updates only if nobody changed the record since it was read. */
  async updateStatus(
    record: { id: string; version: number },
    data: {
      status: AttendanceStatus;
      validWindowCount?: number;
      evaluatedAt?: Date;
    },
  ): Promise<boolean> {
    const { count } = await this.db.client.attendanceRecord.updateMany({
      where: { id: record.id, version: record.version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }

  reviewQueue(
    institutionId: string,
    filter: {
      courseIds: string[] | null;
      courseId?: string;
      sessionId?: string;
      limit: number;
      cursor?: string;
    },
  ): Promise<RecordWithWindows[]> {
    return this.db.client.attendanceRecord.findMany({
      where: {
        institutionId,
        status: 'REVIEW_REQUIRED',
        ...(filter.courseIds && { courseId: { in: filter.courseIds } }),
        ...(filter.courseId && { courseId: filter.courseId }),
        ...(filter.sessionId && { sessionId: filter.sessionId }),
        ...(filter.cursor && { id: { gt: filter.cursor } }),
      },
      include: WITH_VALID_WINDOWS,
      orderBy: { id: 'asc' },
      take: filter.limit + 1,
    });
  }

  findForStudent(
    institutionId: string,
    studentUserId: string,
    filter: { courseId?: string; limit: number; cursor?: string },
  ): Promise<RecordWithWindows[]> {
    return this.db.client.attendanceRecord.findMany({
      where: {
        institutionId,
        studentUserId,
        ...(filter.courseId && { courseId: filter.courseId }),
        ...(filter.cursor && { id: { lt: filter.cursor } }),
      },
      include: WITH_VALID_WINDOWS,
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }

  statusCountsForStudent(institutionId: string, studentUserId: string) {
    return this.db.client.attendanceRecord.groupBy({
      by: ['courseId', 'status'],
      where: { institutionId, studentUserId },
      _count: { _all: true },
    });
  }

  statusCountsForSession(institutionId: string, sessionId: string) {
    return this.db.client.attendanceRecord.groupBy({
      by: ['status'],
      where: { institutionId, sessionId },
      _count: { _all: true },
    });
  }

  /** Reporting: one row per record of the given sessions. */
  outcomesOfSessions(institutionId: string, sessionIds: string[]) {
    return this.db.client.attendanceRecord.findMany({
      where: { institutionId, sessionId: { in: sessionIds } },
      select: {
        sessionId: true,
        studentUserId: true,
        status: true,
        anonymisedAt: true,
      },
    });
  }

  /** SIS push: the session's records with the time of their last review. */
  findWithLastReview(institutionId: string, sessionId: string) {
    return this.db.client.attendanceRecord.findMany({
      where: { institutionId, sessionId },
      select: {
        studentUserId: true,
        status: true,
        evaluatedAt: true,
        anonymisedAt: true,
        reviews: {
          select: { decidedAt: true },
          orderBy: { decidedAt: 'desc' },
          take: 1,
        },
      },
    });
  }

  /** Reporting: records per course and status, anonymised ones included. */
  countsByCourse(institutionId: string, courseIds: string[]) {
    return this.db.client.attendanceRecord.groupBy({
      by: ['courseId', 'status'],
      where: { institutionId, courseId: { in: courseIds } },
      _count: { _all: true },
    });
  }

  /** Reporting: records per course, student and status (anonymised records have no student). */
  countsByCourseAndStudent(institutionId: string, courseIds: string[]) {
    return this.db.client.attendanceRecord.groupBy({
      by: ['courseId', 'studentUserId', 'status'],
      where: {
        institutionId,
        courseId: { in: courseIds },
        anonymisedAt: null,
      },
      _count: { _all: true },
    });
  }

  countByStatus(
    institutionId: string,
    status: AttendanceStatus,
    evaluatedBetween?: { from: Date; to: Date },
  ): Promise<number> {
    return this.db.client.attendanceRecord.count({
      where: {
        institutionId,
        status,
        ...(evaluatedBetween && {
          evaluatedAt: { gte: evaluatedBetween.from, lt: evaluatedBetween.to },
        }),
      },
    });
  }

  /** Retention: records of sessions before the cutoff still under review (UC-17 4a). */
  countUnderReviewBefore(institutionId: string, before: Date): Promise<number> {
    return this.db.client.attendanceRecord.count({
      where: {
        institutionId,
        status: 'REVIEW_REQUIRED',
        createdAt: { lt: before },
      },
    });
  }

  /**
   * Retention: unlinks records from the student by replacing the student ID
   * with a random one, and clears the free-text review reasons. Counts stay
   * usable for statistics. Records under review are skipped.
   */
  async anonymiseBefore(
    institutionId: string,
    before: Date,
    now: Date,
  ): Promise<number> {
    const ids = await this.db.client.attendanceRecord.findMany({
      where: {
        institutionId,
        createdAt: { lt: before },
        anonymisedAt: null,
        status: { not: 'REVIEW_REQUIRED' },
      },
      select: { id: true },
    });
    if (ids.length === 0) return 0;
    const recordIds = ids.map((r) => r.id);
    await this.db.client.attendanceReview.updateMany({
      where: { recordId: { in: recordIds } },
      data: { reason: '' },
    });
    return this.db.client.$executeRaw`
      UPDATE "AttendanceRecord"
      SET "studentUserId" = gen_random_uuid(), "anonymisedAt" = ${now}
      WHERE "id" = ANY(${recordIds}::uuid[])`;
  }
}
