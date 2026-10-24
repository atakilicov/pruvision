import { Injectable } from '@nestjs/common';
import { InstitutionDirectory } from '../../institution/index.js';
import { isOverdue } from '../domain/device.js';
import { AlertsRepository } from '../repositories/alerts.repository.js';
import { DevicesRepository } from '../repositories/devices.repository.js';

export interface FleetSummary {
  /** Devices in service (not decommissioned). */
  total: number;
  /** Heard from within the institution's offline limit. */
  online: number;
  safeHold: number;
  openAlerts: number;
}

/** Device figures for other modules (W02 dashboard). */
@Injectable()
export class DeviceFleet {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly alerts: AlertsRepository,
    private readonly institutions: InstitutionDirectory,
  ) {}

  async summary(institutionId: string, now: Date): Promise<FleetSummary> {
    const [devices, openAlerts, institution] = await Promise.all([
      this.devices.presence(institutionId),
      this.alerts.countOpen(institutionId),
      this.institutions.findById(institutionId),
    ]);
    const limit = institution?.deviceOfflineAlertMinutes ?? 15;
    return {
      total: devices.length,
      online: devices.filter(
        (d) => d.lastSeenAt !== null && !isOverdue(d.lastSeenAt, now, limit),
      ).length,
      safeHold: devices.filter((d) => d.state === 'SAFE_HOLD').length,
      openAlerts,
    };
  }
}
