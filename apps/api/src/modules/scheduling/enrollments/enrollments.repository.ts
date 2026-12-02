import { Injectable } from '@nestjs/common';
import type {
  Enrollment,
  EnrollmentStatus,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class EnrollmentsRepository {
  constructor(private readonly db: Database) {}

  findPage(
    courseId: string,
    filter: { limit: number; cursor?: string; status?: EnrollmentStatus },
  ): Promise<Enrollment[]> {
    return this.db.client.enrollment.findMany({
      where: {
        courseId,
        ...(filter.cursor && { id: { gt: filter.cursor } }),
        ...(filter.status && { status: filter.status }),
      },
      orderBy: { id: 'asc' },
      take: filter.limit + 1,
    });
  }

  findMany(courseId: string, studentUserIds: string[]): Promise<Enrollment[]> {
    return this.db.client.enrollment.findMany({
      where: { courseId, studentUserId: { in: studentUserIds } },
    });
  }

  async isEnrolled(courseId: string, studentUserId: string): Promise<boolean> {
    const count = await this.db.client.enrollment.count({
      where: { courseId, studentUserId, status: 'ENROLLED' },
    });
    return count > 0;
  }

  async enrolledStudentIds(courseId: string): Promise<string[]> {
    const rows = await this.db.client.enrollment.findMany({
      where: { courseId, status: 'ENROLLED' },
      select: { studentUserId: true },
    });
    return rows.map((r) => r.studentUserId);
  }

  /** Enrolled students per course; courses without any are absent. */
  async enrolledCounts(courseIds: string[]): Promise<Map<string, number>> {
    if (courseIds.length === 0) return new Map();
    const rows = await this.db.client.enrollment.groupBy({
      by: ['courseId'],
      where: { courseId: { in: [...new Set(courseIds)] }, status: 'ENROLLED' },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.courseId, r._count._all]));
  }

  find(courseId: string, studentUserId: string): Promise<Enrollment | null> {
    return this.db.client.enrollment.findUnique({
      where: { courseId_studentUserId: { courseId, studentUserId } },
    });
  }

  /** Enrols, or re-enrols a withdrawn student. */
  async enroll(
    institutionId: string,
    courseId: string,
    studentUserId: string,
  ): Promise<void> {
    await this.db.client.enrollment.upsert({
      where: { courseId_studentUserId: { courseId, studentUserId } },
      create: { institutionId, courseId, studentUserId },
      update: { status: 'ENROLLED', withdrawnAt: null },
    });
  }

  async withdraw(
    courseId: string,
    studentUserId: string,
    at: Date,
  ): Promise<boolean> {
    const { count } = await this.db.client.enrollment.updateMany({
      where: { courseId, studentUserId, status: 'ENROLLED' },
      data: { status: 'WITHDRAWN', withdrawnAt: at },
    });
    return count === 1;
  }
}
