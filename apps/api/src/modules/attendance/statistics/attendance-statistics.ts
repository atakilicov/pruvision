import { Injectable } from '@nestjs/common';
import type { AttendanceStatus } from '../domain/evaluation.js';
import { EvidenceRepository } from '../repositories/evidence.repository.js';
import { RecordsRepository } from '../repositories/records.repository.js';

export type StatusCounts = Partial<Record<AttendanceStatus, number>>;

export interface RecordOutcome {
  sessionId: string;
  /** A random ID once the record is anonymised (`anonymisedAt` set). */
  studentUserId: string;
  status: AttendanceStatus;
  anonymisedAt: Date | null;
}

/** One record of a session as it is reported to another system. */
export interface SessionOutcome {
  studentUserId: string;
  status: AttendanceStatus;
  /** When the current status was set: the last review, else the evaluation. */
  decidedAt: Date | null;
  anonymised: boolean;
}

/** Read-only figures for reports and dashboards (UC-10, UC-17, W02). */
@Injectable()
export class AttendanceStatistics {
  constructor(
    private readonly records: RecordsRepository,
    private readonly evidence: EvidenceRepository,
  ) {}

  /** Students who gave valid evidence in this window (the device's live counter). */
  studentsInWindow(
    institutionId: string,
    sessionId: string,
    windowIndex: number,
  ): Promise<number> {
    return this.evidence.studentsInWindow(
      institutionId,
      sessionId,
      windowIndex,
    );
  }

  outcomesOfSessions(
    institutionId: string,
    sessionIds: string[],
  ): Promise<RecordOutcome[]> {
    if (sessionIds.length === 0) return Promise.resolve([]);
    return this.records.outcomesOfSessions(institutionId, sessionIds);
  }

  /** Every record of one session, with the time its status was decided. */
  async sessionOutcomes(
    institutionId: string,
    sessionId: string,
  ): Promise<SessionOutcome[]> {
    const rows = await this.records.findWithLastReview(
      institutionId,
      sessionId,
    );
    return rows.map((row) => ({
      studentUserId: row.studentUserId,
      status: row.status,
      decidedAt: row.reviews[0]?.decidedAt ?? row.evaluatedAt,
      anonymised: row.anonymisedAt !== null,
    }));
  }

  async countsByCourse(
    institutionId: string,
    courseIds: string[],
  ): Promise<Map<string, StatusCounts>> {
    const result = new Map<string, StatusCounts>();
    if (courseIds.length === 0) return result;
    const rows = await this.records.countsByCourse(institutionId, [
      ...new Set(courseIds),
    ]);
    for (const row of rows) {
      const counts = result.get(row.courseId) ?? {};
      counts[row.status] = row._count._all;
      result.set(row.courseId, counts);
    }
    return result;
  }

  /** Per course, then per student (anonymised records left out): how many records ended in each status. */
  async countsByCourseAndStudent(
    institutionId: string,
    courseIds: string[],
  ): Promise<Map<string, Map<string, StatusCounts>>> {
    const result = new Map<string, Map<string, StatusCounts>>();
    if (courseIds.length === 0) return result;
    const rows = await this.records.countsByCourseAndStudent(institutionId, [
      ...new Set(courseIds),
    ]);
    for (const row of rows) {
      const students = result.get(row.courseId) ?? new Map();
      const counts: StatusCounts = students.get(row.studentUserId) ?? {};
      counts[row.status] = row._count._all;
      students.set(row.studentUserId, counts);
      result.set(row.courseId, students);
    }
    return result;
  }

  awaitingReview(institutionId: string): Promise<number> {
    return this.records.countByStatus(institutionId, 'REVIEW_REQUIRED');
  }

  verifiedBetween(
    institutionId: string,
    from: Date,
    to: Date,
  ): Promise<number> {
    return this.records.countByStatus(institutionId, 'VERIFIED', { from, to });
  }
}
