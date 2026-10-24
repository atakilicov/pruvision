import { Injectable } from '@nestjs/common';
import type { DeviceEnrolment } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class EnrolmentsRepository {
  constructor(private readonly db: Database) {}

  async create(data: {
    serialNumber: string;
    pairingCodeHash: string;
    csrPem: string;
    firmwareVersion: string;
    hwRevision: string | null;
    expiresAt: Date;
  }): Promise<DeviceEnrolment> {
    return this.db.client.deviceEnrolment.create({ data });
  }

  /** The newest unclaimed, unexpired enrolment with this serial and code. */
  findClaimable(
    serialNumber: string,
    pairingCodeHash: string,
    now: Date,
  ): Promise<DeviceEnrolment | null> {
    return this.db.client.deviceEnrolment.findFirst({
      where: {
        serialNumber,
        pairingCodeHash,
        claimedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  findLatest(
    serialNumber: string,
    pairingCodeHash: string,
  ): Promise<DeviceEnrolment | null> {
    return this.db.client.deviceEnrolment.findFirst({
      where: { serialNumber, pairingCodeHash },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markClaimed(id: string, deviceId: string, at: Date): Promise<boolean> {
    const { count } = await this.db.client.deviceEnrolment.updateMany({
      where: { id, claimedAt: null },
      data: { claimedAt: at, deviceId },
    });
    return count === 1;
  }
}
