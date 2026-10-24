import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRoles } from '../../../shared/auth/decorators.js';
import { PlatformRole } from '../../../shared/auth/roles.js';
import {
  PlatformSettingsResponse,
  UpdatePlatformSettingsDto,
} from './dto/platform-settings.dto.js';
import { PlatformSettingsService } from './platform-settings.service.js';

@ApiTags('Platform')
@ApiBearerAuth()
@PlatformRoles(PlatformRole.SUPERADMIN)
@Controller('platform/settings')
export class PlatformSettingsController {
  constructor(private readonly settings: PlatformSettingsService) {}

  @Get()
  get(): Promise<PlatformSettingsResponse> {
    return this.settings.current();
  }

  /** UC-19 step 4; logged in the platform audit log. */
  @Patch()
  update(
    @Body() dto: UpdatePlatformSettingsDto,
  ): Promise<PlatformSettingsResponse> {
    return this.settings.update(dto);
  }
}
