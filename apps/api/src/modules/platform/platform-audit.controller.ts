import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRoles } from '../../shared/auth/decorators.js';
import { PlatformRole } from '../../shared/auth/roles.js';
import { mapPage } from '../../shared/pagination/cursor-page.js';
import {
  AuditEntryResponse,
  AuditPageResponse,
  AuditQueries,
  AuditQuery,
} from '../audit/index.js';

@ApiTags('Platform')
@ApiBearerAuth()
@Controller('platform/audit-log')
export class PlatformAuditController {
  constructor(private readonly audit: AuditQueries) {}

  /** UC-19 step 5: platform-level actions (tenants, platform roles, firmware), newest first. */
  @Get()
  @PlatformRoles(PlatformRole.SUPERADMIN)
  async list(@Query() query: AuditQuery): Promise<AuditPageResponse> {
    return mapPage(await this.audit.page(null, query), AuditEntryResponse.from);
  }
}
