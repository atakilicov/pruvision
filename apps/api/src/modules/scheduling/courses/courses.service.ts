import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../../shared/pagination/cursor-page.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { MemberDirectory } from '../../identity/index.js';
import { TermsRepository } from '../terms/terms.repository.js';
import {
  CourseData,
  CourseFilter,
  CoursesRepository,
  CourseWithInstructors,
} from './courses.repository.js';

export interface CourseView {
  course: CourseWithInstructors;
  instructors: { userId: string; fullName: string }[];
}

/**
 * Courses and instructor assignment (UC-12). Admins manage every course;
 * an instructor sees and manages only the courses assigned to them.
 */
@Injectable()
export class CoursesService {
  constructor(
    private readonly courses: CoursesRepository,
    private readonly terms: TermsRepository,
    private readonly members: MemberDirectory,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(
    filter: Omit<CourseFilter, 'instructorUserId'>,
  ): Promise<CursorPage<CourseView>> {
    const rows = await this.courses.findPage(this.tenant.institutionId, {
      ...filter,
      ...(!this.isAdmin() && { instructorUserId: this.tenant.user.userId }),
    });
    const page = toCursorPage(rows, filter.limit);
    return { items: await this.views(page.items), nextCursor: page.nextCursor };
  }

  async get(id: string): Promise<CourseView> {
    return (await this.views([await this.requireManageable(id)]))[0];
  }

  /** The course, if the caller is an admin or one of its instructors. */
  async requireManageable(id: string): Promise<CourseWithInstructors> {
    const course = await this.courses.findById(this.tenant.institutionId, id);
    if (!course)
      throw DomainError.notFound('COURSE_NOT_FOUND', 'Course not found', {
        id,
      });
    const assigned = course.instructors.some(
      (i) => i.userId === this.tenant.user.userId,
    );
    if (!this.isAdmin() && !assigned) {
      throw DomainError.forbidden(
        'COURSE_NOT_ASSIGNED',
        'You are not an instructor of this course',
      );
    }
    return course;
  }

  /** UC-12 step 2, with the instructors in the same transaction. */
  @Transactional()
  async create(
    input: CourseData & { termId: string; instructorUserIds?: string[] },
  ): Promise<CourseView> {
    const institutionId = this.tenant.institutionId;
    if (!(await this.terms.findById(institutionId, input.termId))) {
      throw DomainError.invalid('TERM_NOT_FOUND', 'The term does not exist', {
        termId: input.termId,
      });
    }
    const { termId, instructorUserIds = [], ...data } = input;
    await this.assertInstructors(institutionId, instructorUserIds);
    let created;
    try {
      created = await this.courses.create(institutionId, termId, data);
    } catch (error) {
      throw codeTakenOr(error, input.code);
    }
    if (instructorUserIds.length > 0) {
      await this.courses.addInstructors(created.id, instructorUserIds);
      await this.audit.record({
        institutionId,
        actor: { type: 'USER', userId: this.tenant.user.userId },
        action: 'COURSE_INSTRUCTORS_CHANGED',
        entityType: 'Course',
        entityId: created.id,
        data: { from: [], to: instructorUserIds },
      });
    }
    return this.get(created.id);
  }

  async update(id: string, data: Partial<CourseData>): Promise<CourseView> {
    await this.requireManageable(id);
    try {
      return (
        await this.views([
          await this.courses.update(this.tenant.institutionId, id, data),
        ])
      )[0];
    } catch (error) {
      throw codeTakenOr(error, data.code);
    }
  }

  async archive(id: string): Promise<void> {
    await this.requireManageable(id);
    await this.courses.archive(this.tenant.institutionId, id, this.clock.now());
  }

  @Transactional()
  async setInstructors(id: string, userIds: string[]): Promise<CourseView> {
    const institutionId = this.tenant.institutionId;
    const course = await this.requireManageable(id);
    // Only people being added are checked: a course whose instructor was
    // deactivated later can still be saved, with or without that person.
    const assigned = new Set(course.instructors.map((i) => i.userId));
    await this.assertInstructors(
      institutionId,
      userIds.filter((userId) => !assigned.has(userId)),
    );
    await this.courses.replaceInstructors(id, userIds);
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action: 'COURSE_INSTRUCTORS_CHANGED',
      entityType: 'Course',
      entityId: id,
      data: { from: course.instructors.map((i) => i.userId), to: userIds },
    });
    return this.get(id);
  }

  private async assertInstructors(
    institutionId: string,
    userIds: string[],
  ): Promise<void> {
    const invalid = await this.members.missingWithRole(
      institutionId,
      userIds,
      'INSTRUCTOR',
    );
    if (invalid.length > 0) {
      throw DomainError.invalid(
        'NOT_AN_INSTRUCTOR',
        'Some users are not instructors of this institution',
        { userIds: invalid },
      );
    }
  }

  private isAdmin(): boolean {
    return this.tenant.user.roles.includes('INSTITUTION_ADMIN');
  }

  private async views(courses: CourseWithInstructors[]): Promise<CourseView[]> {
    const members = await this.members.findMembers(
      this.tenant.institutionId,
      courses.flatMap((c) => c.instructors.map((i) => i.userId)),
    );
    return courses.map((course) => ({
      course,
      instructors: course.instructors.map((i) => ({
        userId: i.userId,
        fullName: members.get(i.userId)?.fullName ?? '',
      })),
    }));
  }
}

function codeTakenOr(error: unknown, code: string | undefined): unknown {
  return isUniqueViolation(error)
    ? DomainError.conflict(
        'COURSE_CODE_TAKEN',
        'A course with this code already exists in the term',
        {
          code,
        },
      )
    : error;
}
