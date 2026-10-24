import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { mapPage } from '../../../shared/pagination/cursor-page.js';
import {
  EnrollStudentsDto,
  ListEnrollmentsQuery,
} from './dto/enrollment.dto.js';
import {
  EnrollmentPageResponse,
  EnrollmentResponse,
} from './dto/enrollment.response.js';
import { EnrollmentsService } from './enrollments.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Enrollments')
@ApiBearerAuth()
@Controller('courses/:courseId/enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async list(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: ListEnrollmentsQuery,
  ): Promise<EnrollmentPageResponse> {
    return mapPage(
      await this.enrollments.list(courseId, query),
      EnrollmentResponse.from,
    );
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN)
  async enroll(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: EnrollStudentsDto,
  ): Promise<EnrollmentResponse[]> {
    return (await this.enrollments.enroll(courseId, dto.studentUserIds)).map(
      EnrollmentResponse.from,
    );
  }

  @Post(':studentUserId/withdraw')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN)
  async withdraw(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('studentUserId', ParseUUIDPipe) studentUserId: string,
  ): Promise<EnrollmentResponse> {
    return EnrollmentResponse.from(
      await this.enrollments.withdraw(courseId, studentUserId),
    );
  }
}
