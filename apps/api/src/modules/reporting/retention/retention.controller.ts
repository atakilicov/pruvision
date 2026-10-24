import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { RetentionRunResponse } from './dto/retention.response.js';
import { RetentionRunsRepository } from './retention-runs.repository.js';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('retention')
export class RetentionController {
  constructor(
    private readonly runs: RetentionRunsRepository,
    private readonly tenant: TenantContext,
  ) {}

  /** UC-17: the last 50 retention runs, newest first. */
  @Get('runs')
  @Roles(InstitutionRole.INSTITUTION_ADMIN)
  async list(): Promise<RetentionRunResponse[]> {
    return (await this.runs.list(this.tenant.institutionId)).map(
      RetentionRunResponse.from,
    );
  }
}
