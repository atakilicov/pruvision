import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type {
  Enrollment,
  EnrollmentStatus,
} from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../../shared/pagination/cursor-page.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { MemberDirectory, MemberSummary } from '../../identity/index.js';
import { CoursesService } from '../courses/courses.service.js';
import { EnrollmentsRepository } from './enrollments.repository.js';

export interface EnrollmentView {
  enrollment: Enrollment;
  student: MemberSummary | undefined;
}

/** Students of a course (UC-12, UC-13). */
@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly enrollments: EnrollmentsRepository,
    private readonly courses: CoursesService,
    private readonly members: MemberDirectory,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(
    courseId: string,
    filter: { limit: number; cursor?: string; status?: EnrollmentStatus },
  ): Promise<CursorPage<EnrollmentView>> {
    await this.courses.requireManageable(courseId);
    const page = toCursorPage(
      await this.enrollments.findPage(courseId, filter),
      filter.limit,
    );
    return { items: await this.views(page.items), nextCursor: page.nextCursor };
  }

  @Transactional()
  async enroll(
    courseId: string,
    studentUserIds: string[],
  ): Promise<EnrollmentView[]> {
    const institutionId = this.tenant.institutionId;
    await this.courses.requireManageable(courseId);
    const invalid = await this.members.missingWithRole(
      institutionId,
      studentUserIds,
      'STUDENT',
    );
    if (invalid.length > 0) {
      throw DomainError.invalid(
        'NOT_A_STUDENT',
        'Some users are not students of this institution',
        {
          userIds: invalid,
        },
      );
    }
    for (const studentUserId of studentUserIds) {
      await this.enrollments.enroll(institutionId, courseId, studentUserId);
    }
    return this.views(
      await this.enrollments.findMany(courseId, studentUserIds),
    );
  }

  async withdraw(
    courseId: string,
    studentUserId: string,
  ): Promise<EnrollmentView> {
    await this.courses.requireManageable(courseId);
    if (
      !(await this.enrollments.withdraw(
        courseId,
        studentUserId,
        this.clock.now(),
      ))
    ) {
      throw DomainError.notFound(
        'ENROLLMENT_NOT_FOUND',
        'The student is not enrolled',
        {
          studentUserId,
        },
      );
    }
    return (
      await this.views(
        await this.enrollments.findMany(courseId, [studentUserId]),
      )
    )[0];
  }

  private async views(enrollments: Enrollment[]): Promise<EnrollmentView[]> {
    const students = await this.members.findMembers(
      this.tenant.institutionId,
      enrollments.map((e) => e.studentUserId),
    );
    return enrollments.map((enrollment) => ({
      enrollment,
      student: students.get(enrollment.studentUserId),
    }));
  }
}
