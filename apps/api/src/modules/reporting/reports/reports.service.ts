import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import {
  type CourseReport,
  ReportBuilder,
  type InstitutionReport,
  type InstitutionReportFilter,
} from './report-builder.js';

/** UC-10 (instructor, own courses) and UC-17 (admin, institution-wide). */
@Injectable()
export class ReportsService {
  constructor(
    private readonly builder: ReportBuilder,
    private readonly scheduling: SchedulingFacade,
    private readonly tenant: TenantContext,
  ) {}

  async courseReport(
    courseId: string,
    range: { from?: Date; to?: Date },
  ): Promise<CourseReport> {
    await this.scheduling.assertCanManageCourse(courseId);
    return this.builder.courseReport(this.tenant.institutionId, {
      courseId,
      ...range,
    });
  }

  institutionReport(
    filter: InstitutionReportFilter,
  ): Promise<InstitutionReport> {
    return this.builder.institutionReport(this.tenant.institutionId, filter);
  }
}
