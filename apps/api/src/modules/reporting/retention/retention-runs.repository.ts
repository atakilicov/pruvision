import { Injectable } from '@nestjs/common';
import type { RetentionRun } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class RetentionRunsRepository {
  constructor(private readonly db: Database) {}

  start(institutionId: string, startedAt: Date): Promise<RetentionRun> {
    return this.db.client.retentionRun.create({
      data: { institutionId, startedAt },
    });
  }

  async finish(
    id: string,
    data: {
      finishedAt: Date;
      evidenceDeleted?: number;
      recordsAnonymised?: number;
      postponed?: number;
      error?: string;
    },
  ): Promise<void> {
    await this.db.client.retentionRun.update({ where: { id }, data });
  }

  list(institutionId: string): Promise<RetentionRun[]> {
    return this.db.client.retentionRun.findMany({
      where: { institutionId },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
  }
}
