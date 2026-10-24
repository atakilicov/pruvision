import { Logger } from '@nestjs/common';

/** Payload of the retained `schedule` topic (api-design §8). */
export interface DeviceSchedule {
  /** Seconds since epoch of the build; the device reports the version it applied. */
  scheduleVersion: number;
  validUntil: string;
  /** Name of the device's room, shown on the display; null when unassigned. */
  roomName: string | null;
  sessions: {
    sessionId: string;
    courseCode: string;
    courseTitle: string;
    instructorName: string | null;
    startsAt: string;
    endsAt: string;
    toleranceMinutes: number;
    qrEnabled: boolean;
    /** Enrolled students: the device shows "0/N" until the first `live` message. */
    enrolled: number;
    /** Base64; the device derives the window tokens itself (api-design §7.1). */
    identifierSecret: string;
    windows: { index: number; startsAt: string; endsAt: string }[];
  }[];
}

export interface DesiredConfig {
  configVersion: number;
  txPowerDbm: number;
  advIntervalMs: number;
  displayMode: string;
  locale: 'TR' | 'EN';
}

/** The `config/desired` payload of a stored device configuration. */
export function desiredConfig(saved: {
  desiredVersion: number;
  txPowerDbm: number;
  advIntervalMs: number;
  displayMode: string;
  locale: 'TR' | 'EN';
}): DesiredConfig {
  return {
    configVersion: saved.desiredVersion,
    txPowerDbm: saved.txPowerDbm,
    advIntervalMs: saved.advIntervalMs,
    displayMode: saved.displayMode,
    locale: saved.locale,
  };
}

export interface DeviceCommandMessage {
  cmdId: string;
  type:
    | 'SESSION_PAUSE'
    | 'SESSION_RESUME'
    | 'SESSION_END'
    | 'RESYNC'
    | 'REBOOT'
    | 'IDENTIFY'
    | 'IDENTIFY_STOP';
  args?: Record<string, unknown>;
}

/** Payload of the `live` topic: the open window's counter (device-protocol §3.9). */
export interface LiveCount {
  sessionId: string;
  windowIndex: number;
  /** Students with valid evidence in this window. */
  present: number;
  enrolled: number;
}

/** Payload of the `ota` topic (device-protocol §3.8, UC-18). */
export interface FirmwareOffer {
  rolloutId: string;
  version: string;
  /** Short-lived HTTPS link to the image. */
  url: string;
  sha256: string;
  /** Base64 signature over the image, checked by the device with its pinned key. */
  signature: string;
}

/**
 * Port to the Physical Masters (api-design §8: `schedule`, `config/desired`,
 * `cmd` topics). The MQTT adapter implements it; until then messages are logged.
 */
export abstract class DeviceChannel {
  abstract publishSchedule(
    deviceId: string,
    schedule: DeviceSchedule,
  ): Promise<void>;
  abstract publishDesiredConfig(
    deviceId: string,
    config: DesiredConfig,
  ): Promise<void>;
  abstract sendCommand(
    deviceId: string,
    command: DeviceCommandMessage,
  ): Promise<void>;
  abstract offerFirmware(deviceId: string, offer: FirmwareOffer): Promise<void>;
  abstract publishLive(deviceId: string, count: LiveCount): Promise<void>;
  /** Removes what the broker keeps for a decommissioned device (its session secrets). */
  abstract forget(deviceId: string): Promise<void>;
}

export class LoggingDeviceChannel extends DeviceChannel {
  private readonly logger = new Logger('DeviceChannel');

  async publishSchedule(
    deviceId: string,
    schedule: DeviceSchedule,
  ): Promise<void> {
    this.logger.log(
      `schedule → ${deviceId}: ${schedule.sessions.length} sessions, v${schedule.scheduleVersion}`,
    );
  }

  async publishDesiredConfig(
    deviceId: string,
    config: DesiredConfig,
  ): Promise<void> {
    this.logger.log(`config/desired → ${deviceId}: v${config.configVersion}`);
  }

  async sendCommand(
    deviceId: string,
    command: DeviceCommandMessage,
  ): Promise<void> {
    this.logger.log(`cmd → ${deviceId}: ${command.type} (${command.cmdId})`);
  }

  async offerFirmware(deviceId: string, offer: FirmwareOffer): Promise<void> {
    this.logger.log(`ota → ${deviceId}: ${offer.version} (${offer.rolloutId})`);
  }

  async publishLive(deviceId: string, count: LiveCount): Promise<void> {
    this.logger.log(
      `live → ${deviceId}: window ${count.windowIndex} ${count.present}/${count.enrolled}`,
    );
  }

  async forget(deviceId: string): Promise<void> {
    this.logger.log(`forget ${deviceId}`);
  }
}
