import { Injectable } from '@nestjs/common';
import type { MasterState, Prisma } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

const WITH_DETAILS = {
  config: true,
  certificates: {
    where: { revokedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
  alerts: {
    where: { status: { not: 'CLOSED' } },
    orderBy: { openedAt: 'asc' },
  },
} satisfies Prisma.PhysicalMasterInclude;

export type DeviceWithDetails = Prisma.PhysicalMasterGetPayload<{
  include: typeof WITH_DETAILS;
}>;

@Injectable()
export class DevicesRepository {
  constructor(private readonly db: Database) {}

  list(
    institutionId: string,
    filter: { state?: MasterState; roomId?: string },
  ): Promise<DeviceWithDetails[]> {
    return this.db.client.physicalMaster.findMany({
      where: {
        institutionId,
        ...(filter.state
          ? { state: filter.state }
          : { state: { not: 'DECOMMISSIONED' } }),
        ...(filter.roomId && { roomId: filter.roomId }),
      },
      include: WITH_DETAILS,
      orderBy: { serialNumber: 'asc' },
    });
  }

  findById(
    institutionId: string,
    id: string,
  ): Promise<DeviceWithDetails | null> {
    return this.db.client.physicalMaster.findFirst({
      where: { id, institutionId },
      include: WITH_DETAILS,
    });
  }

  /** For device-originated messages: the device ID is authenticated by its certificate. */
  findActive(id: string) {
    return this.db.client.physicalMaster.findFirst({
      where: { id, state: { not: 'DECOMMISSIONED' } },
    });
  }

  findActiveBySerial(serialNumber: string) {
    return this.db.client.physicalMaster.findFirst({
      where: { serialNumber, state: { not: 'DECOMMISSIONED' } },
    });
  }

  findActiveInRoom(institutionId: string, roomId: string, excludeId?: string) {
    return this.db.client.physicalMaster.findFirst({
      where: {
        institutionId,
        roomId,
        state: { not: 'DECOMMISSIONED' },
        ...(excludeId && { id: { not: excludeId } }),
      },
    });
  }

  /** Dashboard: last contact and state of every device in service. */
  presence(institutionId: string) {
    return this.db.client.physicalMaster.findMany({
      where: { institutionId, state: { not: 'DECOMMISSIONED' } },
      select: { state: true, lastSeenAt: true },
    });
  }

  /** Platform (UC-18): every device in service, without room or schedule data. */
  fleet(filter: { institutionId?: string; firmwareVersion?: string } = {}) {
    return this.db.client.physicalMaster.findMany({
      where: {
        state: { not: 'DECOMMISSIONED' },
        ...(filter.institutionId && { institutionId: filter.institutionId }),
        ...(filter.firmwareVersion && {
          firmwareVersion: filter.firmwareVersion,
        }),
      },
      select: {
        id: true,
        institutionId: true,
        serialNumber: true,
        state: true,
        firmwareVersion: true,
        hwRevision: true,
        lastSeenAt: true,
      },
      orderBy: { serialNumber: 'asc' },
    });
  }

  /** System job: every device still in service, all institutions. */
  allActive() {
    return this.db.client.physicalMaster.findMany({
      where: { state: { not: 'DECOMMISSIONED' } },
      select: {
        id: true,
        institutionId: true,
        serialNumber: true,
        roomId: true,
        lastSeenAt: true,
        registeredAt: true,
      },
    });
  }

  /** A decommissioned device may be registered again under the same serial. */
  create(data: {
    institutionId: string;
    serialNumber: string;
    roomId: string;
    firmwareVersion: string;
    hwRevision: string | null;
    registeredAt: Date;
  }) {
    return this.db.client.physicalMaster.upsert({
      where: { serialNumber: data.serialNumber },
      create: { ...data, state: 'CONNECTING' },
      update: {
        ...data,
        state: 'CONNECTING',
        lastSeenAt: null,
        decommissionedAt: null,
      },
    });
  }

  async update(
    id: string,
    data: Prisma.PhysicalMasterUncheckedUpdateInput,
  ): Promise<void> {
    await this.db.client.physicalMaster.update({ where: { id }, data });
  }

  async createCertificate(
    data: Prisma.DeviceCertificateUncheckedCreateInput,
  ): Promise<void> {
    await this.db.client.deviceCertificate.create({ data });
  }

  activeCertificate(deviceId: string) {
    return this.db.client.deviceCertificate.findFirst({
      where: { deviceId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeCertificates(deviceId: string, at: Date): Promise<void> {
    await this.db.client.deviceCertificate.updateMany({
      where: { deviceId, revokedAt: null },
      data: { revokedAt: at },
    });
  }

  upsertConfig(
    deviceId: string,
    data: Omit<Prisma.DeviceConfigUncheckedCreateInput, 'deviceId'>,
  ) {
    return this.db.client.deviceConfig.upsert({
      where: { deviceId },
      create: { ...data, deviceId },
      update: data,
    });
  }

  async acknowledgeCommand(
    deviceId: string,
    commandId: string,
    data: {
      status: 'ACKNOWLEDGED' | 'FAILED';
      ackedAt: Date;
      error: string | null;
    },
  ): Promise<void> {
    await this.db.client.deviceCommand.updateMany({
      where: { id: commandId, deviceId, status: 'SENT' },
      data,
    });
  }

  findCommand(id: string) {
    return this.db.client.deviceCommand.findUnique({ where: { id } });
  }

  async createCommand(data: Prisma.DeviceCommandUncheckedCreateInput) {
    return this.db.client.deviceCommand.create({ data });
  }

  /** UC-15: the latest commands sent to one device, newest first. */
  recentCommands(deviceId: string, take: number) {
    return this.db.client.deviceCommand.findMany({
      where: { deviceId },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
