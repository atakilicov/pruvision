import { Transactional } from '@nestjs-cls/transactional';
import { Injectable, Logger } from '@nestjs/common';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { Clock } from '../../../shared/time/clock.js';
import { DEVICE_ALERT_OPENED, type DeviceAlertOpenedEvent } from '../events.js';
import { isReportableState } from '../domain/device.js';
import { AlertsRepository } from '../repositories/alerts.repository.js';
import { DevicesRepository } from '../repositories/devices.repository.js';

/** Payload of the device's `status` topic (api-design §8). */
export interface DeviceStatus {
  state?: unknown;
  firmwareVersion?: string;
  configVersion?: number;
  scheduleVersion?: number;
  timeSource?: string;
}

/**
 * Messages from Physical Masters. The device ID comes from the client
 * certificate, so it is trusted; the payload is not.
 */
@Injectable()
export class DeviceTelemetryService {
  private readonly logger = new Logger(DeviceTelemetryService.name);

  constructor(
    private readonly devices: DevicesRepository,
    private readonly alerts: AlertsRepository,
    private readonly outbox: Outbox,
    private readonly clock: Clock,
  ) {}

  /** UC-15: the device confirms or rejects a command (`cmd/ack`). */
  async handleCommandAck(
    deviceId: string,
    ack: Record<string, unknown>,
  ): Promise<void> {
    if (typeof ack.cmdId !== 'string') return;
    const ok = ack.result === 'OK' || ack.result === undefined;
    await this.devices.acknowledgeCommand(deviceId, ack.cmdId, {
      status: ok ? 'ACKNOWLEDGED' : 'FAILED',
      ackedAt: this.clock.now(),
      error: ok ? null : String(ack.error ?? ack.result).slice(0, 500),
    });
  }

  /**
   * UC-18 4a: a failed or rolled-back update opens OTA_FAILED; a successful
   * one closes it. Returns false for unknown or decommissioned devices.
   */
  @Transactional()
  async handleOtaResult(
    deviceId: string,
    result: 'SUCCEEDED' | 'ROLLED_BACK' | 'FAILED' | undefined,
  ): Promise<boolean> {
    const device = await this.devices.findActive(deviceId);
    if (!device) return false;
    const now = this.clock.now();
    if (result === 'SUCCEEDED') {
      await this.alerts.close(deviceId, ['OTA_FAILED'], now);
    } else if (
      result &&
      (await this.alerts.openIfAbsent(
        device.institutionId,
        deviceId,
        'OTA_FAILED',
        now,
      ))
    ) {
      await this.outbox.publish<DeviceAlertOpenedEvent>(
        DEVICE_ALERT_OPENED,
        {
          deviceId,
          serialNumber: device.serialNumber,
          roomId: device.roomId,
          type: 'OTA_FAILED',
        },
        device.institutionId,
      );
    }
    return true;
  }

  /** Updates presence and state; Safe Hold opens an alert, recovery closes it (SCN-08). */
  @Transactional()
  async handleStatus(deviceId: string, status: DeviceStatus): Promise<void> {
    const device = await this.devices.findActive(deviceId);
    if (!device) {
      this.logger.warn(
        `Status from unknown or decommissioned device ${deviceId}`,
      );
      return;
    }
    const now = this.clock.now();
    const state = isReportableState(status.state) ? status.state : undefined;
    await this.devices.update(deviceId, {
      lastSeenAt: now,
      ...(state && { state }),
      ...(typeof status.firmwareVersion === 'string' && {
        firmwareVersion: status.firmwareVersion,
      }),
      ...(Number.isInteger(status.configVersion) && {
        reportedConfigVersion: status.configVersion,
      }),
      ...(Number.isInteger(status.scheduleVersion) && {
        scheduleVersion: status.scheduleVersion,
      }),
      ...(typeof status.timeSource === 'string' && {
        timeSource: status.timeSource,
      }),
    });
    await this.alerts.close(deviceId, ['DEVICE_OFFLINE'], now);
    if (state === 'SAFE_HOLD') {
      if (
        await this.alerts.openIfAbsent(
          device.institutionId,
          deviceId,
          'SAFE_HOLD',
          now,
        )
      ) {
        await this.outbox.publish<DeviceAlertOpenedEvent>(
          DEVICE_ALERT_OPENED,
          {
            deviceId,
            serialNumber: device.serialNumber,
            roomId: device.roomId,
            type: 'SAFE_HOLD',
          },
          device.institutionId,
        );
      }
    } else if (state) {
      await this.alerts.close(deviceId, ['SAFE_HOLD'], now);
    }
  }
}
