import { Injectable } from '@nestjs/common';
import type {
  SisPush,
  SisPushStatus,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

/** Delivery state of attendance snapshots (sis-integration §6). */
@Injectable()
export class PushRepository {
  constructor(private readonly db: Database) {}

  find(institutionId: string, sessionId: string): Promise<SisPush | null> {
    return this.db.client.sisPush.findFirst({
      where: { sessionId, institutionId },
    });
  }

  /** Records a change of the session: the next snapshot gets a higher revision. */
  async markDirty(
    session: { sessionId: string; institutionId: string; courseId: string },
    now: Date,
  ): Promise<void> {
    await this.db.client.sisPush.upsert({
      where: { sessionId: session.sessionId },
      create: { ...session, nextAttemptAt: now },
      update: {
        revision: { increment: 1 },
        dirty: true,
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: now,
      },
    });
  }

  /** System job, all institutions: pushes whose time has come, oldest first. */
  due(now: Date, institutionIds: string[], limit: number): Promise<SisPush[]> {
    return this.db.client.sisPush.findMany({
      where: {
        dirty: true,
        status: 'PENDING',
        nextAttemptAt: { lte: now },
        institutionId: { in: institutionIds },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });
  }

  /** Nothing to send for this revision. A change recorded meanwhile keeps the row dirty. */
  async settle(sessionId: string, revision: number): Promise<void> {
    await this.db.client.sisPush.updateMany({
      where: { sessionId, revision },
      data: { dirty: false },
    });
  }

  async postpone(sessionId: string, until: Date): Promise<void> {
    await this.db.client.sisPush.updateMany({
      where: { sessionId },
      data: { nextAttemptAt: until },
    });
  }

  async delivered(
    sessionId: string,
    revision: number,
    skippedRecords: number,
    at: Date,
  ): Promise<void> {
    await this.db.client.sisPush.updateMany({
      where: { sessionId },
      data: {
        deliveredAt: at,
        deliveredRevision: revision,
        lastAttemptAt: at,
        skippedRecords,
        attempts: 0,
        lastError: null,
      },
    });
    await this.db.client.sisPush.updateMany({
      where: { sessionId, revision },
      data: { dirty: false, status: 'DELIVERED' },
    });
  }

  async failed(
    sessionId: string,
    outcome: {
      status: SisPushStatus;
      attempts: number;
      nextAttemptAt: Date;
      lastError: string;
    },
    at: Date,
  ): Promise<void> {
    await this.db.client.sisPush.updateMany({
      where: { sessionId },
      data: { ...outcome, lastAttemptAt: at },
    });
  }

  list(
    institutionId: string,
    status: SisPushStatus | undefined,
    limit: number,
  ): Promise<SisPush[]> {
    return this.db.client.sisPush.findMany({
      where: { institutionId, ...(status && { status }) },
      orderBy: { updatedAt: 'desc' },
      take: limit,
    });
  }

  async countsByStatus(
    institutionId: string,
  ): Promise<Partial<Record<SisPushStatus, number>>> {
    const rows = await this.db.client.sisPush.groupBy({
      by: ['status'],
      where: { institutionId },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  }
}
