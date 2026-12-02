import type {
  DeviceAlert,
  DeviceCommand,
} from '../../../../generated/prisma/client.js';
import type { DeviceView } from '../devices.service.js';

export class DeviceAlertResponse {
  id: string;
  deviceId: string;
  type: 'DEVICE_OFFLINE' | 'SAFE_HOLD' | 'OTA_FAILED';
  status: 'OPEN' | 'ACKNOWLEDGED' | 'CLOSED';
  openedAt: Date;
  acknowledgedAt: Date | null;
  closedAt: Date | null;

  static from(alert: DeviceAlert): DeviceAlertResponse {
    return {
      id: alert.id,
      deviceId: alert.deviceId,
      type: alert.type,
      status: alert.status,
      openedAt: alert.openedAt,
      acknowledgedAt: alert.acknowledgedAt,
      closedAt: alert.closedAt,
    };
  }
}

/** A command sent to the device and its answer on `cmd/ack` (UC-15). */
export class DeviceCommandResponse {
  id: string;
  type:
    | 'SESSION_PAUSE'
    | 'SESSION_RESUME'
    | 'SESSION_END'
    | 'RESYNC'
    | 'REBOOT'
    | 'IDENTIFY'
    | 'IDENTIFY_STOP';
  /** SENT until the device answers; ACKNOWLEDGED or FAILED afterwards. */
  status: 'PENDING' | 'SENT' | 'ACKNOWLEDGED' | 'FAILED' | 'EXPIRED';
  /** The device's reason when it rejected the command. */
  error: string | null;
  createdAt: Date;
  sentAt: Date | null;
  ackedAt: Date | null;

  static from(command: DeviceCommand): DeviceCommandResponse {
    return {
      id: command.id,
      type: command.type,
      status: command.status,
      error: command.error,
      createdAt: command.createdAt,
      sentAt: command.sentAt,
      ackedAt: command.ackedAt,
    };
  }
}

export class DeviceConfigResponse {
  /** Version the backend wants. */
  desiredVersion: number;
  /** Version the device last reported; differs while a change is pending (UC-15 4a). */
  reportedVersion: number | null;
  txPowerDbm: number;
  advIntervalMs: number;
  displayMode: string;
  locale: 'TR' | 'EN';
}

export class DeviceCertificateResponse {
  serialHex: string;
  notAfter: Date;
}

export class DeviceResponse {
  id: string;
  serialNumber: string;
  roomId: string | null;
  roomName: string | null;
  /** Last state reported by the device (Fig. 12). */
  state: string;
  /** Reported within the institution's offline limit. */
  online: boolean;
  lastSeenAt: Date | null;
  firmwareVersion: string | null;
  hwRevision: string | null;
  timeSource: string | null;
  /** Schedule version the device last applied (seconds since epoch of its build). */
  scheduleVersion: number | null;
  config: DeviceConfigResponse | null;
  certificate: DeviceCertificateResponse | null;
  openAlerts: DeviceAlertResponse[];
  registeredAt: Date;

  static from({ device, roomName, online }: DeviceView): DeviceResponse {
    const certificate = device.certificates[0];
    return {
      id: device.id,
      serialNumber: device.serialNumber,
      roomId: device.roomId,
      roomName,
      state: device.state,
      online,
      lastSeenAt: device.lastSeenAt,
      firmwareVersion: device.firmwareVersion,
      hwRevision: device.hwRevision,
      timeSource: device.timeSource,
      scheduleVersion: device.scheduleVersion,
      config: device.config && {
        desiredVersion: device.config.desiredVersion,
        reportedVersion: device.reportedConfigVersion,
        txPowerDbm: device.config.txPowerDbm,
        advIntervalMs: device.config.advIntervalMs,
        displayMode: device.config.displayMode,
        locale: device.config.locale,
      },
      certificate: certificate
        ? { serialHex: certificate.serialHex, notAfter: certificate.notAfter }
        : null,
      openAlerts: device.alerts.map(DeviceAlertResponse.from),
      registeredAt: device.registeredAt,
    };
  }
}

/** Where a Physical Master reaches this server; the panel sends it over USB. */
export class DeviceServerResponse {
  /** Base URL for provisioning, e.g. http://192.168.1.20:3000. */
  apiUrl: string;
  mqttHost: string;
  mqttPort: number;
}

/** I10: what the instructor of a session sees of the device in its room. */
export class ClassroomDeviceResponse {
  id: string;
  serialNumber: string;
  roomName: string | null;
  /** Last state reported by the device (Fig. 12), e.g. BROADCASTING, SAFE_HOLD. */
  state: string;
  /** Reported within the institution's offline limit. */
  online: boolean;
  lastSeenAt: Date | null;
  firmwareVersion: string | null;
  /** NTP, RTC or NONE; without trusted time the device stays in Safe Hold. */
  timeSource: string | null;
  openAlerts: ('DEVICE_OFFLINE' | 'SAFE_HOLD' | 'OTA_FAILED')[];

  static from({ device, roomName, online }: DeviceView): ClassroomDeviceResponse {
    return {
      id: device.id,
      serialNumber: device.serialNumber,
      roomName,
      state: device.state,
      online,
      lastSeenAt: device.lastSeenAt,
      firmwareVersion: device.firmwareVersion,
      timeSource: device.timeSource,
      openAlerts: device.alerts.map((a) => a.type),
    };
  }
}
