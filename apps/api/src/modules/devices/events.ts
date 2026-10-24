/** Published by the devices module through the outbox. */
export const OTA_STATUS_REPORTED = 'devices.OtaStatusReported';

export interface OtaStatusReportedEvent {
  deviceId: string;
  rolloutId: string;
  phase: string;
  result?: 'SUCCEEDED' | 'ROLLED_BACK' | 'FAILED';
  error?: string;
}

export const DEVICE_ALERT_OPENED = 'devices.DeviceAlertOpened';

export interface DeviceAlertOpenedEvent {
  deviceId: string;
  serialNumber: string;
  roomId: string | null;
  type: 'DEVICE_OFFLINE' | 'SAFE_HOLD' | 'OTA_FAILED';
}
