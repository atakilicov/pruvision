import { Injectable } from '@nestjs/common';
import { Clock } from '../../../shared/time/clock.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { DeviceChannel, type FirmwareOffer } from '../device-channel.js';
import { isOverdue } from '../domain/device.js';
import { DevicesRepository } from '../repositories/devices.repository.js';

export interface FleetDevice {
  id: string;
  institutionId: string;
  serialNumber: string;
  state: string;
  firmwareVersion: string | null;
  hwRevision: string | null;
  lastSeenAt: Date | null;
  online: boolean;
}

/**
 * Platform view of the Physical Masters (UC-18): no rooms, schedules or
 * attendance data, only what fleet operations need.
 */
@Injectable()
export class DeviceFirmware {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly institutions: InstitutionDirectory,
    private readonly channel: DeviceChannel,
    private readonly clock: Clock,
  ) {}

  async fleet(
    filter: { institutionId?: string; firmwareVersion?: string } = {},
  ): Promise<FleetDevice[]> {
    const rows = await this.devices.fleet(filter);
    const institutions = await this.institutions.findByIds(
      rows.map((r) => r.institutionId),
    );
    const now = this.clock.now();
    return rows.map((r) => ({
      ...r,
      online:
        r.lastSeenAt !== null &&
        !isOverdue(
          r.lastSeenAt,
          now,
          institutions.get(r.institutionId)?.deviceOfflineAlertMinutes ?? 15,
        ),
    }));
  }

  /** Devices among `ids` that are in service; the others are left out. */
  async inService(ids: string[]): Promise<FleetDevice[]> {
    const wanted = new Set(ids);
    return (await this.fleet()).filter((d) => wanted.has(d.id));
  }

  /** Sends the `ota` message; the device reports progress on `ota/status`. */
  offer(deviceId: string, offer: FirmwareOffer): Promise<void> {
    return this.channel.offerFirmware(deviceId, offer);
  }
}
