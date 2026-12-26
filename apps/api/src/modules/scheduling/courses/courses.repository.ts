import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

const WITH_INSTRUCTORS = { instructors: true } satisfies Prisma.CourseInclude;

const SUMMARY = {
  id: true,
  code: true,
  title: true,
  termId: true,
  department: true,
} satisfies Prisma.CourseSelect;

export type CourseWithInstructors = Prisma.CourseGetPayload<{
  include: typeof WITH_INSTRUCTORS;
}>;

export interface CourseFilter {
  limit: number;
  cursor?: string;
  termId?: string;
  q?: string;
  /** Only courses this instructor is assigned to. */
  instructorUserId?: string;
}

export interface CourseData {
  code: string;
  title: string;
  department?: string;
}

/** Every query is scoped by `institutionId`; archived courses are invisible. */
@Injectable()
export class CoursesRepository {
  constructor(private readonly db: Database) {}

  findPage(
    institutionId: string,
    filter: CourseFilter,
  ): Promise<CourseWithInstructors[]> {
    return this.db.client.course.findMany({
      where: {
        institutionId,
        archivedAt: null,
        ...(filter.cursor && { id: { gt: filter.cursor } }),
        ...(filter.termId && { termId: filter.termId }),
        ...(filter.instructorUserId && {
          instructors: { some: { userId: filter.instructorUserId } },
        }),
        ...(filter.q && {
          OR: [
            { code: { contains: filter.q, mode: 'insensitive' as const } },
            { title: { contains: filter.q, mode: 'insensitive' as const } },
          ],
        }),
      },
      include: WITH_INSTRUCTORS,
      orderBy: { id: 'asc' },
      take: filter.limit + 1,
    });
  }

  findById(
    institutionId: string,
    id: string,
  ): Promise<CourseWithInstructors | null> {
    return this.db.client.course.findFirst({
      where: { id, institutionId, archivedAt: null },
      include: WITH_INSTRUCTORS,
    });
  }

  /** Imports match courses by term and code, ignoring case. */
  findByTermAndCode(
    institutionId: string,
    termId: string,
    code: string,
  ): Promise<CourseWithInstructors | null> {
    return this.db.client.course.findFirst({
      where: {
        institutionId,
        termId,
        code: { equals: code, mode: 'insensitive' },
        archivedAt: null,
      },
      include: WITH_INSTRUCTORS,
    });
  }

  /** SIS sync: the term's active courses. */
  findByTerm(
    institutionId: string,
    termId: string,
  ): Promise<CourseWithInstructors[]> {
    return this.db.client.course.findMany({
      where: { institutionId, termId, archivedAt: null },
      include: WITH_INSTRUCTORS,
    });
  }

  /** SIS sync: courses by ID, archived ones included. */
  findByIds(
    institutionId: string,
    ids: string[],
  ): Promise<CourseWithInstructors[]> {
    return this.db.client.course.findMany({
      where: { institutionId, id: { in: ids } },
      include: WITH_INSTRUCTORS,
    });
  }

  /** Imports: natural keys of every active course. */
  keys(institutionId: string) {
    return this.db.client.course.findMany({
      where: { institutionId, archivedAt: null },
      select: { id: true, termId: true, code: true },
    });
  }

  /** Call inside a transaction: keeps the current instructors. */
  async addInstructors(courseId: string, userIds: string[]): Promise<void> {
    await this.db.client.courseInstructor.createMany({
      data: userIds.map((userId) => ({ courseId, userId })),
      skipDuplicates: true,
    });
  }

  create(
    institutionId: string,
    termId: string,
    data: CourseData,
  ): Promise<CourseWithInstructors> {
    return this.db.client.course.create({
      data: { ...data, institutionId, termId },
      include: WITH_INSTRUCTORS,
    });
  }

  update(
    institutionId: string,
    id: string,
    data: Partial<CourseData>,
  ): Promise<CourseWithInstructors> {
    return this.db.client.course.update({
      where: { id, institutionId },
      data,
      include: WITH_INSTRUCTORS,
    });
  }

  async archive(institutionId: string, id: string, at: Date): Promise<void> {
    await this.db.client.course.update({
      where: { id, institutionId },
      data: { archivedAt: at },
    });
  }

  async idsTaughtBy(institutionId: string, userId: string): Promise<string[]> {
    const rows = await this.db.client.course.findMany({
      where: { institutionId, instructors: { some: { userId } } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  findSummaries(institutionId: string, ids: string[]) {
    return this.db.client.course.findMany({
      where: { institutionId, id: { in: ids } },
      select: SUMMARY,
    });
  }

  /** Reporting (UC-17): active courses matching the filter, by code. */
  findForReport(
    institutionId: string,
    filter: { termId?: string; department?: string; courseId?: string },
  ) {
    return this.db.client.course.findMany({
      where: {
        institutionId,
        archivedAt: null,
        ...(filter.termId && { termId: filter.termId }),
        ...(filter.department && { department: filter.department }),
        ...(filter.courseId && { id: filter.courseId }),
      },
      select: SUMMARY,
      orderBy: { code: 'asc' },
    });
  }

  /** Call inside a transaction: replaces the whole set. */
  async replaceInstructors(courseId: string, userIds: string[]): Promise<void> {
    await this.db.client.courseInstructor.deleteMany({ where: { courseId } });
    await this.db.client.courseInstructor.createMany({
      data: userIds.map((userId) => ({ courseId, userId })),
    });
  }
}
