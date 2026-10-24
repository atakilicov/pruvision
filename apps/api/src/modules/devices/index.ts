// Public API of the devices module.
export { DevicesModule } from './devices.module.js';
export {
  DeviceTelemetryService,
  type DeviceStatus,
} from './telemetry/device-telemetry.service.js';
export { DeviceFleet, type FleetSummary } from './registry/device-fleet.js';
export {
  DeviceFirmware,
  type FleetDevice,
} from './registry/device-firmware.js';
export type { FirmwareOffer } from './device-channel.js';
export { MqttConnection } from './mqtt/mqtt-connection.js';
export * from './events.js';
