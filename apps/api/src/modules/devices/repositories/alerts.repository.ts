import { Injectable } from '@nestjs/common';
import type {
  DeviceAlert,
  DeviceAlertStatus,
  DeviceAlertType,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class AlertsRepository {
  constructor(private readonly db: Database) {}

  list(
    institutionId: string,
    status?: DeviceAlertStatus,
  ): Promise<DeviceAlert[]> {
    return this.db.client.deviceAlert.findMany({
      where: {
        institutionId,
        ...(status ? { status } : { status: { not: 'CLOSED' } }),
      },
      orderBy: { openedAt: 'desc' },
      take: 500,
    });
  }

  countOpen(institutionId: string): Promise<number> {
    return this.db.client.deviceAlert.count({
      where: { institutionId, status: { not: 'CLOSED' } },
    });
  }

  findById(institutionId: string, id: string): Promise<DeviceAlert | null> {
    return this.db.client.deviceAlert.findFirst({
      where: { id, institutionId },
    });
  }

  /** Opens an alert unless one of this type is already open or acknowledged. Returns true if opened. */
  async openIfAbsent(
    institutionId: string,
    deviceId: string,
    type: DeviceAlertType,
    at: Date,
  ): Promise<boolean> {
    const existing = await this.db.client.deviceAlert.count({
      where: { deviceId, type, status: { not: 'CLOSED' } },
    });
    if (existing > 0) return false;
    await this.db.client.deviceAlert.create({
      data: { institutionId, deviceId, type, openedAt: at },
    });
    return true;
  }

  /** SCN-08: alerts close by themselves when the cause is gone. */
  async close(
    deviceId: string,
    types: DeviceAlertType[],
    at: Date,
  ): Promise<number> {
    const { count } = await this.db.client.deviceAlert.updateMany({
      where: { deviceId, type: { in: types }, status: { not: 'CLOSED' } },
      data: { status: 'CLOSED', closedAt: at },
    });
    return count;
  }

  async acknowledge(id: string, userId: string, at: Date): Promise<boolean> {
    const { count } = await this.db.client.deviceAlert.updateMany({
      where: { id, status: 'OPEN' },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: at,
        acknowledgedByUserId: userId,
      },
    });
    return count === 1;
  }
}
