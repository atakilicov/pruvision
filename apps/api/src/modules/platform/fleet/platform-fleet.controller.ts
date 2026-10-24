import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRoles } from '../../../shared/auth/decorators.js';
import { PlatformRole } from '../../../shared/auth/roles.js';
import { DeviceFirmware, type FleetDevice } from '../../devices/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { PlatformHealthResponse } from '../health/dto/platform-health.response.js';
import { PlatformHealthService } from '../health/platform-health.service.js';
import { FleetDevicesQuery } from './dto/fleet.dto.js';
import {
  FleetDeviceResponse,
  type FleetGroupResponse,
  FleetOverviewResponse,
} from './dto/fleet.response.js';

const { SYSTEM_ADMIN, SUPERADMIN } = PlatformRole;

/** UC-18 steps 1–2 (P01, P03): health and the device fleet, no personal data. */
@ApiTags('Platform')
@ApiBearerAuth()
@PlatformRoles(SYSTEM_ADMIN, SUPERADMIN)
@Controller('platform')
export class PlatformFleetController {
  constructor(
    private readonly health: PlatformHealthService,
    private readonly devices: DeviceFirmware,
    private readonly institutions: InstitutionDirectory,
  ) {}

  @Get('health')
  check(): Promise<PlatformHealthResponse> {
    return this.health.check();
  }

  @Get('fleet')
  async fleet(): Promise<FleetOverviewResponse> {
    const devices = await this.devices.fleet();
    const names = await this.institutions.findByIds(
      devices.map((d) => d.institutionId),
    );
    const ids = [...new Set(devices.map((d) => d.institutionId))];
    return {
      totals: group(devices),
      institutions: ids
        .map((id) => ({
          institutionId: id,
          institutionName: names.get(id)?.name ?? '',
          ...group(devices.filter((d) => d.institutionId === id)),
        }))
        .sort((a, b) => a.institutionName.localeCompare(b.institutionName)),
    };
  }

  /** Devices to choose a pilot group from (P03). */
  @Get('fleet/devices')
  async list(
    @Query() query: FleetDevicesQuery,
  ): Promise<FleetDeviceResponse[]> {
    const devices = await this.devices.fleet(query);
    const names = await this.institutions.findByIds(
      devices.map((d) => d.institutionId),
    );
    return devices.map((d) => ({
      ...d,
      institutionName: names.get(d.institutionId)?.name ?? '',
    }));
  }
}

function group(devices: FleetDevice[]): FleetGroupResponse {
  const count = (key: (d: FleetDevice) => string) =>
    devices.reduce<Record<string, number>>((acc, d) => {
      acc[key(d)] = (acc[key(d)] ?? 0) + 1;
      return acc;
    }, {});
  return {
    total: devices.length,
    online: devices.filter((d) => d.online).length,
    byState: count((d) => d.state),
    byFirmware: count((d) => d.firmwareVersion ?? 'unknown'),
  };
}
