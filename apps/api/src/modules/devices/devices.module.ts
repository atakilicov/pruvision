import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment.js';
import { AttendanceModule } from '../attendance/index.js';
import { InstitutionModule } from '../institution/index.js';
import { SchedulingModule } from '../scheduling/index.js';
import { DeviceCertificateAuthority } from './certificate-authority.js';
import { DeviceChannel, LoggingDeviceChannel } from './device-channel.js';
import { LiveCounter } from './live/live-counter.js';
import { DeviceMessageHandler } from './mqtt/device-message.handler.js';
import {
  MQTT_OPTIONS,
  MqttConnection,
  type MqttOptions,
} from './mqtt/mqtt-connection.js';
import { MqttDeviceChannel } from './mqtt/mqtt-device-channel.js';
import { DeviceScheduleSync } from './schedule/device-schedule-sync.js';
import { ProvisioningController } from './provisioning/provisioning.controller.js';
import { ProvisioningService } from './provisioning/provisioning.service.js';
import { DeviceServerAddress } from './provisioning/server-address.js';
import { AlertsService } from './registry/alerts.service.js';
import { ClassroomDeviceController } from './registry/classroom-device.controller.js';
import { ClassroomDeviceService } from './registry/classroom-device.service.js';
import { DeviceFirmware } from './registry/device-firmware.js';
import { DeviceFleet } from './registry/device-fleet.js';
import { DevicesController } from './registry/devices.controller.js';
import { DevicesService } from './registry/devices.service.js';
import { AlertsRepository } from './repositories/alerts.repository.js';
import { DevicesRepository } from './repositories/devices.repository.js';
import { EnrolmentsRepository } from './repositories/enrolments.repository.js';
import { DeviceScheduleService } from './schedule/device-schedule.service.js';
import { DeviceTelemetryService } from './telemetry/device-telemetry.service.js';
import { PresenceMonitor } from './telemetry/presence-monitor.js';

/** Physical Masters: provisioning, registry, telemetry, presence (UC-14, UC-15, NFR-E2). */
@Module({
  imports: [SchedulingModule, InstitutionModule, AttendanceModule],
  controllers: [
    ProvisioningController,
    DevicesController,
    ClassroomDeviceController,
  ],
  providers: [
    ProvisioningService,
    DeviceServerAddress,
    DevicesService,
    ClassroomDeviceService,
    DeviceFleet,
    DeviceFirmware,
    AlertsService,
    DeviceScheduleService,
    DeviceTelemetryService,
    PresenceMonitor,
    LiveCounter,
    DevicesRepository,
    EnrolmentsRepository,
    AlertsRepository,
    MqttConnection,
    DeviceMessageHandler,
    DeviceScheduleSync,
    {
      provide: MQTT_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>): MqttOptions => ({
        url: config.get('MQTT_URL', { infer: true }),
        username: config.get('MQTT_USERNAME', { infer: true }),
        password: config.get('MQTT_PASSWORD', { infer: true }),
      }),
    },
    {
      provide: DeviceChannel,
      inject: [MqttConnection],
      useFactory: (mqtt: MqttConnection) =>
        mqtt.enabled ? new MqttDeviceChannel(mqtt) : new LoggingDeviceChannel(),
    },
    {
      provide: DeviceCertificateAuthority,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => {
        const certificate = config.get('DEVICE_CA_CERT_PEM_B64', {
          infer: true,
        });
        const key = config.get('DEVICE_CA_KEY_PEM_B64', { infer: true });
        if (!certificate || !key)
          return DeviceCertificateAuthority.unconfigured();
        return DeviceCertificateAuthority.fromPem(
          Buffer.from(certificate, 'base64').toString('utf8'),
          Buffer.from(key, 'base64').toString('utf8'),
        );
      },
    },
  ],
  exports: [
    DeviceTelemetryService,
    MqttConnection,
    DeviceFleet,
    DeviceFirmware,
  ],
})
export class DevicesModule {}
