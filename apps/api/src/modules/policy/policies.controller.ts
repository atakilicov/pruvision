import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { IfMatchVersion } from '../../shared/http/if-match.js';
import { DefaultPolicyService } from './default-policy.service.js';
import { InstitutionPolicyDto } from './dto/policy-rules.dto.js';
import {
  InstitutionPolicyResponse,
  PolicyVersionResponse,
} from './dto/policy.response.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Policies')
@ApiBearerAuth()
@Controller('policies/default')
export class PoliciesController {
  constructor(private readonly defaults: DefaultPolicyService) {}

  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async get(): Promise<InstitutionPolicyResponse> {
    return InstitutionPolicyResponse.from(await this.defaults.get());
  }

  /** Saves a new version; running and past sessions keep their snapshot. */
  @Put()
  @Roles(INSTITUTION_ADMIN)
  @ApiHeader({
    name: 'If-Match',
    required: false,
    description: 'Current `version`',
  })
  async set(
    @Body() dto: InstitutionPolicyDto,
    @IfMatchVersion() expectedVersion?: number,
  ): Promise<InstitutionPolicyResponse> {
    const { minAttendanceRatio, limits, ...rules } = dto;
    return InstitutionPolicyResponse.from(
      await this.defaults.set(
        { rules, minAttendanceRatio, limits },
        expectedVersion,
      ),
    );
  }

  @Get('versions')
  @Roles(INSTITUTION_ADMIN)
  async versions(): Promise<PolicyVersionResponse[]> {
    return (await this.defaults.versions()).map(PolicyVersionResponse.from);
  }
}
