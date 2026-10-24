import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import {
  CoursePolicyView,
  PolicyCatalog,
  type PolicyRules,
} from '../../policy/index.js';
import { CoursesService } from './courses.service.js';

/**
 * UC-08. Checks that the caller may manage the course, then delegates to the
 * policy module, which knows nothing about courses beyond their ID.
 */
@Injectable()
export class CoursePolicyService {
  constructor(
    private readonly courses: CoursesService,
    private readonly catalog: PolicyCatalog,
    private readonly tenant: TenantContext,
  ) {}

  async get(courseId: string): Promise<CoursePolicyView> {
    await this.courses.requireManageable(courseId);
    return this.catalog.coursePolicy(this.tenant.institutionId, courseId);
  }

  async set(
    courseId: string,
    rules: PolicyRules,
    expectedVersion?: number,
  ): Promise<CoursePolicyView> {
    await this.courses.requireManageable(courseId);
    return this.catalog.setCoursePolicy(
      this.tenant.institutionId,
      courseId,
      rules,
      this.tenant.user.userId,
      expectedVersion,
    );
  }

  async revert(courseId: string): Promise<CoursePolicyView> {
    await this.courses.requireManageable(courseId);
    return this.catalog.revertCoursePolicy(
      this.tenant.institutionId,
      courseId,
      this.tenant.user.userId,
    );
  }

  async versions(courseId: string) {
    await this.courses.requireManageable(courseId);
    return this.catalog.versions(this.tenant.institutionId, courseId);
  }
}
