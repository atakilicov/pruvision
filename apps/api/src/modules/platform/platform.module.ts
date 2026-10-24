import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/index.js';
import { IdentityModule } from '../identity/index.js';
import { InstitutionModule } from '../institution/index.js';
import { FirmwareDownloadController } from './firmware/firmware-download.controller.js';
import { FirmwareController } from './firmware/firmware.controller.js';
import { FirmwareRepository } from './firmware/firmware.repository.js';
import { FirmwareService } from './firmware/firmware.service.js';
import { PlatformFleetController } from './fleet/platform-fleet.controller.js';
import { PlatformHealthRepository } from './health/platform-health.repository.js';
import { PlatformHealthService } from './health/platform-health.service.js';
import { PlatformInstitutionsController } from './institutions/platform-institutions.controller.js';
import { PlatformInstitutionsService } from './institutions/platform-institutions.service.js';
import { PlatformAuditController } from './platform-audit.controller.js';
import { PlatformSettingsController } from './settings/platform-settings.controller.js';
import { PlatformSettingsRepository } from './settings/platform-settings.repository.js';
import { PlatformSettingsService } from './settings/platform-settings.service.js';
import { PlatformStaffController } from './staff/platform-staff.controller.js';

/** Platform administration: tenants, platform staff, settings, health, fleet and OTA (UC-18, UC-19). */
@Module({
  imports: [InstitutionModule, IdentityModule, DevicesModule],
  controllers: [
    PlatformInstitutionsController,
    PlatformStaffController,
    PlatformSettingsController,
    PlatformFleetController,
    PlatformAuditController,
    FirmwareController,
    FirmwareDownloadController,
  ],
  providers: [
    PlatformInstitutionsService,
    PlatformSettingsService,
    PlatformSettingsRepository,
    PlatformHealthService,
    PlatformHealthRepository,
    FirmwareService,
    FirmwareRepository,
  ],
})
export class PlatformModule {}
