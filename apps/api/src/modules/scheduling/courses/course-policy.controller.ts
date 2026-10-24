import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { IfMatchVersion } from '../../../shared/http/if-match.js';
import {
  CoursePolicyResponse,
  PolicyRulesDto,
  PolicyVersionResponse,
} from '../../policy/index.js';
import { CoursePolicyService } from './course-policy.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Course policy')
@ApiBearerAuth()
@Roles(INSTITUTION_ADMIN, INSTRUCTOR)
@Controller('courses/:courseId/policy')
export class CoursePolicyController {
  constructor(private readonly coursePolicy: CoursePolicyService) {}

  /** The policy in force and the limits the instructor may choose from. */
  @Get()
  async get(
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<CoursePolicyResponse> {
    return CoursePolicyResponse.from(await this.coursePolicy.get(courseId));
  }

  /** Saves a new course version; it applies only to sessions that have not started. */
  @Put()
  @ApiHeader({
    name: 'If-Match',
    required: false,
    description: 'Current `version`',
  })
  async set(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: PolicyRulesDto,
    @IfMatchVersion() expectedVersion?: number,
  ): Promise<CoursePolicyResponse> {
    return CoursePolicyResponse.from(
      await this.coursePolicy.set(courseId, dto, expectedVersion),
    );
  }

  /** The course follows the institution default again. */
  @Delete()
  async revert(
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<CoursePolicyResponse> {
    return CoursePolicyResponse.from(await this.coursePolicy.revert(courseId));
  }

  @Get('versions')
  async versions(
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<PolicyVersionResponse[]> {
    return (await this.coursePolicy.versions(courseId)).map(
      PolicyVersionResponse.from,
    );
  }
}
