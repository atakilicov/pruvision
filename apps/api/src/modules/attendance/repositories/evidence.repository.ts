import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class EvidenceRepository {
  constructor(private readonly db: Database) {}

  findByEvent(studentUserId: string, eventId: string) {
    return this.db.client.attendanceEvidence.findUnique({
      where: { studentUserId_eventId: { studentUserId, eventId } },
      select: { status: true, windowIndex: true, exclusionReason: true },
    });
  }

  async create(
    data: Prisma.AttendanceEvidenceUncheckedCreateInput,
  ): Promise<void> {
    await this.db.client.attendanceEvidence.create({ data });
  }

  /** UC-04 4b: additional evidence counts once per window. */
  async hasValidAdditional(
    recordId: string,
    windowIndex: number,
  ): Promise<boolean> {
    const count = await this.db.client.attendanceEvidence.count({
      where: {
        recordId,
        windowIndex,
        status: 'VALID',
        source: { in: ['QR_CODE', 'NFC_TAG'] },
      },
    });
    return count > 0;
  }

  validObservations(institutionId: string, sessionId: string) {
    return this.db.client.attendanceEvidence.findMany({
      where: { institutionId, status: 'VALID', record: { sessionId } },
      select: { windowIndex: true, studentUserId: true },
    });
  }

  /** Live counter: students with valid evidence in one window of the session. */
  async studentsInWindow(
    institutionId: string,
    sessionId: string,
    windowIndex: number,
  ): Promise<number> {
    const rows = await this.db.client.attendanceEvidence.findMany({
      where: {
        institutionId,
        status: 'VALID',
        windowIndex,
        record: { sessionId },
      },
      select: { studentUserId: true },
      distinct: ['studentUserId'],
    });
    return rows.length;
  }

  /** Retention: evidence of sessions before the cutoff, except records under review. */
  async deleteBefore(institutionId: string, before: Date): Promise<number> {
    const { count } = await this.db.client.attendanceEvidence.deleteMany({
      where: {
        institutionId,
        record: {
          createdAt: { lt: before },
          status: { not: 'REVIEW_REQUIRED' },
        },
      },
    });
    return count;
  }
}
