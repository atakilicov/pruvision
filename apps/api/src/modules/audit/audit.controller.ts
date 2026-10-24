import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { mapPage } from '../../shared/pagination/cursor-page.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import { AuditQueries } from './audit-queries.js';
import { AuditQuery } from './dto/audit.dto.js';
import { AuditEntryResponse, AuditPageResponse } from './dto/audit.response.js';

@ApiTags('Audit log')
@ApiBearerAuth()
@Controller('audit-log')
export class AuditController {
  constructor(
    private readonly audit: AuditQueries,
    private readonly tenant: TenantContext,
  ) {}

  /** The institution's audit log, newest first (NFR-S5). */
  @Get()
  @Roles(InstitutionRole.INSTITUTION_ADMIN)
  async list(@Query() query: AuditQuery): Promise<AuditPageResponse> {
    return mapPage(
      await this.audit.page(this.tenant.institutionId, query),
      AuditEntryResponse.from,
    );
  }
}
