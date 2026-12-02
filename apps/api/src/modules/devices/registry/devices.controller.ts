import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { ClaimDeviceDto } from '../provisioning/dto/provisioning.dto.js';
import { ProvisioningService } from '../provisioning/provisioning.service.js';
import { DeviceServerAddress } from '../provisioning/server-address.js';
import { AlertsService } from './alerts.service.js';
import {
  ListAlertsQuery,
  ListDevicesQuery,
  MoveDeviceDto,
  UpdateDeviceConfigDto,
} from './dto/device.dto.js';
import {
  DeviceAlertResponse,
  DeviceCommandResponse,
  DeviceResponse,
  DeviceServerResponse,
} from './dto/device.response.js';
import { DevicesService } from './devices.service.js';

/** Physical Masters of the institution (UC-14, UC-15; W07, W08). */
@ApiTags('Devices')
@ApiBearerAuth()
@Roles(InstitutionRole.INSTITUTION_ADMIN)
@Controller()
export class DevicesController {
  constructor(
    private readonly devices: DevicesService,
    private readonly provisioning: ProvisioningService,
    private readonly alerts: AlertsService,
    private readonly server: DeviceServerAddress,
  ) {}

  @Get('devices')
  async list(@Query() query: ListDevicesQuery): Promise<DeviceResponse[]> {
    return (await this.devices.list(query)).map(DeviceResponse.from);
  }

  /** UC-14: serial number and pairing code as shown on the device in Provisioning. */
  @Post('devices/claims')
  async claim(@Body() dto: ClaimDeviceDto): Promise<DeviceResponse> {
    return DeviceResponse.from(
      await this.devices.get(await this.provisioning.claim(dto)),
    );
  }

  /** Setup over USB: the server addresses the panel writes to a device. */
  @Get('devices/server-address')
  serverAddress(): DeviceServerResponse {
    return {
      apiUrl: this.server.apiUrl(),
      mqttHost: this.server.mqttHost(),
      mqttPort: this.server.mqttPort(),
    };
  }

  @Get('devices/:id')
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<DeviceResponse> {
    return DeviceResponse.from(await this.devices.get(id));
  }

  @Patch('devices/:id/config')
  @HttpCode(HttpStatus.ACCEPTED)
  async updateConfig(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeviceConfigDto,
  ): Promise<DeviceResponse> {
    return DeviceResponse.from(await this.devices.updateConfig(id, dto));
  }

  @Put('devices/:id/room')
  async move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveDeviceDto,
  ): Promise<DeviceResponse> {
    return DeviceResponse.from(await this.devices.moveToRoom(id, dto.roomId));
  }

  @Post('devices/:id/resync')
  @HttpCode(HttpStatus.ACCEPTED)
  resync(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ commandId: string }> {
    return this.devices.resync(id);
  }

  /** Restarts a reporting device; 409 DEVICE_NOT_REPORTING while it is silent. */
  @Post('devices/:id/reboot')
  @HttpCode(HttpStatus.ACCEPTED)
  reboot(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ commandId: string }> {
    return this.devices.reboot(id);
  }

  /**
   * Flashes the display white and blinks the LED for 30 s so the device can be
   * found; 409 DEVICE_NOT_REPORTING while it is silent.
   */
  @Post('devices/:id/identify')
  @HttpCode(HttpStatus.ACCEPTED)
  identify(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ commandId: string }> {
    return this.devices.identify(id);
  }

  /** Stops the flashing started by `identify`; 409 DEVICE_NOT_REPORTING while it is silent. */
  @Post('devices/:id/identify/stop')
  @HttpCode(HttpStatus.ACCEPTED)
  stopIdentify(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ commandId: string }> {
    return this.devices.stopIdentify(id);
  }

  /** The latest 20 commands, newest first, with the device's answers. */
  @Get('devices/:id/commands')
  async commands(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DeviceCommandResponse[]> {
    return (await this.devices.commands(id)).map(DeviceCommandResponse.from);
  }

  @Post('devices/:id/decommission')
  @HttpCode(HttpStatus.NO_CONTENT)
  async decommission(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.devices.decommission(id);
  }

  @Get('device-alerts')
  async alertsList(
    @Query() query: ListAlertsQuery,
  ): Promise<DeviceAlertResponse[]> {
    return (await this.alerts.list(query.status)).map(DeviceAlertResponse.from);
  }

  @Post('device-alerts/:id/acknowledge')
  @HttpCode(HttpStatus.OK)
  async acknowledge(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DeviceAlertResponse> {
    return DeviceAlertResponse.from(await this.alerts.acknowledge(id));
  }
}
