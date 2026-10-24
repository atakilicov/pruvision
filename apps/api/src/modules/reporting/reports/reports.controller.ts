import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { CourseReportQuery, InstitutionReportQuery } from './dto/report.dto.js';
import {
  CourseReportResponse,
  InstitutionReportResponse,
} from './dto/report.response.js';
import { ReportsService } from './reports.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** UC-10: per-student ratio and per-session counts; students below the minimum are flagged. */
  @Get('courses/:courseId')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async course(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: CourseReportQuery,
  ): Promise<CourseReportResponse> {
    return CourseReportResponse.from(
      await this.reports.courseReport(courseId, query),
    );
  }

  /** UC-17: per-course statistics for the institution. */
  @Get('institution')
  @Roles(INSTITUTION_ADMIN)
  async institution(
    @Query() query: InstitutionReportQuery,
  ): Promise<InstitutionReportResponse> {
    return InstitutionReportResponse.from(
      await this.reports.institutionReport(query),
    );
  }
}
