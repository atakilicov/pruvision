import { Injectable } from '@nestjs/common';
import type {
  FirmwareRelease,
  RolloutTargetStatus,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

const WITH_TARGETS = { targets: true } as const;

@Injectable()
export class FirmwareRepository {
  constructor(private readonly db: Database) {}

  createRelease(data: {
    version: string;
    sha256: string;
    signature: string;
    storageKey: string;
    notes: string | null;
    uploadedByUserId: string;
  }): Promise<FirmwareRelease> {
    return this.db.client.firmwareRelease.create({ data });
  }

  findRelease(id: string): Promise<FirmwareRelease | null> {
    return this.db.client.firmwareRelease.findUnique({ where: { id } });
  }

  findReleaseByVersion(version: string): Promise<FirmwareRelease | null> {
    return this.db.client.firmwareRelease.findUnique({ where: { version } });
  }

  /** Newest first, with the status of every roll-out target. */
  releases() {
    return this.db.client.firmwareRelease.findMany({
      include: { rollouts: { include: WITH_TARGETS } },
      orderBy: { createdAt: 'desc' },
    });
  }

  createRollout(data: {
    releaseId: string;
    createdByUserId: string;
    deviceIds: string[];
  }) {
    return this.db.client.firmwareRollout.create({
      data: {
        releaseId: data.releaseId,
        createdByUserId: data.createdByUserId,
        targets: {
          create: data.deviceIds.map((deviceId) => ({ deviceId })),
        },
      },
      include: { ...WITH_TARGETS, release: true },
    });
  }

  findRollout(id: string) {
    return this.db.client.firmwareRollout.findUnique({
      where: { id },
      include: { ...WITH_TARGETS, release: true },
    });
  }

  findTarget(rolloutId: string, deviceId: string) {
    return this.db.client.rolloutTarget.findUnique({
      where: { rolloutId_deviceId: { rolloutId, deviceId } },
    });
  }

  async updateTarget(
    rolloutId: string,
    deviceId: string,
    data: { status: RolloutTargetStatus; error?: string | null },
  ): Promise<void> {
    await this.db.client.rolloutTarget.update({
      where: { rolloutId_deviceId: { rolloutId, deviceId } },
      data,
    });
  }
}
