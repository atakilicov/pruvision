import { Injectable } from '@nestjs/common';
import type { AuditEntry, Prisma } from '../../generated/prisma/client.js';
import { Database } from '../../shared/prisma/database.js';

@Injectable()
export class AuditRepository {
  constructor(private readonly db: Database) {}

  async create(entry: Prisma.AuditEntryUncheckedCreateInput): Promise<void> {
    await this.db.client.auditEntry.create({ data: entry });
  }

  /** Newest first; `institutionId` null selects platform entries. */
  findPage(
    institutionId: string | null,
    filter: AuditFilter,
  ): Promise<AuditEntry[]> {
    return this.db.client.auditEntry.findMany({
      where: {
        institutionId,
        ...(filter.action && { action: filter.action }),
        ...(filter.entityType && { entityType: filter.entityType }),
        ...(filter.entityId && { entityId: filter.entityId }),
        ...(filter.actorId && { actorId: filter.actorId }),
        ...((filter.from || filter.to) && {
          occurredAt: {
            ...(filter.from && { gte: filter.from }),
            ...(filter.to && { lt: filter.to }),
          },
        }),
        ...(filter.cursor && { id: { lt: filter.cursor } }),
      },
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }
}

export interface AuditFilter {
  limit: number;
  cursor?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  from?: Date;
  to?: Date;
}
