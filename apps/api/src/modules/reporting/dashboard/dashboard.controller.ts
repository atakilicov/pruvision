import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { DashboardService } from './dashboard.service.js';
import { InstitutionDashboardResponse } from './dto/dashboard.response.js';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** W02: today's sessions, records, devices and alerts. */
  @Get('institution')
  @Roles(InstitutionRole.INSTITUTION_ADMIN)
  async institution(): Promise<InstitutionDashboardResponse> {
    return InstitutionDashboardResponse.from(
      await this.dashboard.institution(),
    );
  }
}
