import { Injectable } from '@nestjs/common';
import type {
  ExportFormat,
  ExportScope,
  Prisma,
  ReportExport,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class ExportsRepository {
  constructor(private readonly db: Database) {}

  create(data: {
    institutionId: string;
    requestedByUserId: string;
    scope: ExportScope;
    format: ExportFormat;
    filters: Prisma.InputJsonObject;
  }): Promise<ReportExport> {
    return this.db.client.reportExport.create({ data });
  }

  findById(id: string): Promise<ReportExport | null> {
    return this.db.client.reportExport.findUnique({ where: { id } });
  }

  findOwn(
    institutionId: string,
    userId: string,
    id: string,
  ): Promise<ReportExport | null> {
    return this.db.client.reportExport.findFirst({
      where: { id, institutionId, requestedByUserId: userId },
    });
  }

  listOwn(institutionId: string, userId: string): Promise<ReportExport[]> {
    return this.db.client.reportExport.findMany({
      where: { institutionId, requestedByUserId: userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /** Moves PENDING to RUNNING; false if another worker already took it. */
  async claim(id: string): Promise<boolean> {
    const { count } = await this.db.client.reportExport.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'RUNNING' },
    });
    return count === 1;
  }

  async complete(
    id: string,
    data: { storageKey: string; completedAt: Date; expiresAt: Date },
  ): Promise<void> {
    await this.db.client.reportExport.update({
      where: { id },
      data: { ...data, status: 'READY' },
    });
  }

  async fail(id: string, error: string, at: Date): Promise<void> {
    await this.db.client.reportExport.update({
      where: { id },
      data: { status: 'FAILED', error, completedAt: at },
    });
  }

  /** Retention job: ready exports past their expiry, all institutions. */
  expiredBefore(now: Date) {
    return this.db.client.reportExport.findMany({
      where: { status: 'READY', expiresAt: { lt: now } },
      select: { id: true, storageKey: true },
    });
  }

  async markExpired(id: string): Promise<void> {
    await this.db.client.reportExport.update({
      where: { id },
      data: { status: 'EXPIRED', storageKey: null },
    });
  }
}
