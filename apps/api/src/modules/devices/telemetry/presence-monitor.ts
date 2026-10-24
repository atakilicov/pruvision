import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClsService } from 'nestjs-cls';
import type { Environment } from '../../../config/environment.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { Clock } from '../../../shared/time/clock.js';
import { DEVICE_ALERT_OPENED, type DeviceAlertOpenedEvent } from '../events.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { isOverdue } from '../domain/device.js';
import { AlertsRepository } from '../repositories/alerts.repository.js';
import { DevicesRepository } from '../repositories/devices.repository.js';

/**
 * UC-15 2a / SCN-08: raises DEVICE_OFFLINE for devices silent longer than
 * their institution's limit. Runs every DEVICE_PRESENCE_MS (0 disables it).
 */
@Injectable()
export class PresenceMonitor
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PresenceMonitor.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<number>;

  constructor(
    private readonly devices: DevicesRepository,
    private readonly alerts: AlertsRepository,
    private readonly institutions: InstitutionDirectory,
    private readonly outbox: Outbox,
    private readonly cls: ClsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.get('DEVICE_PRESENCE_MS', { infer: true });
    if (interval > 0)
      this.timer = setInterval(() => void this.tick(), interval);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  /** Returns the number of alerts opened. */
  tick(): Promise<number> {
    this.running ??= this.cls
      .run(() => this.check())
      .catch((error) => {
        this.logger.error('Presence check failed', error);
        return 0;
      })
      .finally(() => (this.running = undefined));
    return this.running;
  }

  private async check(): Promise<number> {
    const now = this.clock.now();
    const devices = await this.devices.allActive();
    const institutions = await this.institutions.findByIds(
      devices.map((d) => d.institutionId),
    );
    let opened = 0;
    for (const device of devices) {
      const limit =
        institutions.get(device.institutionId)?.deviceOfflineAlertMinutes ?? 15;
      if (isOverdue(device.lastSeenAt ?? device.registeredAt, now, limit)) {
        if (
          await this.alerts.openIfAbsent(
            device.institutionId,
            device.id,
            'DEVICE_OFFLINE',
            now,
          )
        ) {
          await this.outbox.publish<DeviceAlertOpenedEvent>(
            DEVICE_ALERT_OPENED,
            {
              deviceId: device.id,
              serialNumber: device.serialNumber,
              roomId: device.roomId,
              type: 'DEVICE_OFFLINE',
            },
            device.institutionId,
          );
          opened++;
        }
      }
    }
    return opened;
  }
}
