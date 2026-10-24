import { Injectable } from '@nestjs/common';
import type { OutboxEvent, Prisma } from '../../generated/prisma/client.js';
import { Database } from '../prisma/database.js';

/** Events that keep failing are left for an operator after this many attempts. */
export const MAX_OUTBOX_ATTEMPTS = 10;

@Injectable()
export class OutboxRepository {
  constructor(private readonly db: Database) {}

  async create(
    type: string,
    payload: unknown,
    institutionId: string | null,
  ): Promise<void> {
    await this.db.client.outboxEvent.create({
      data: { type, payload: payload as Prisma.InputJsonValue, institutionId },
    });
  }

  pending(limit: number): Promise<OutboxEvent[]> {
    return this.db.client.outboxEvent.findMany({
      where: { publishedAt: null, attempts: { lt: MAX_OUTBOX_ATTEMPTS } },
      orderBy: { occurredAt: 'asc' },
      take: limit,
    });
  }

  /** Platform health: undelivered events, retried ones and the ones given up on. */
  async backlog() {
    const undelivered = { publishedAt: null };
    const [pending, retrying, failed, oldest] = await Promise.all([
      this.db.client.outboxEvent.count({
        where: { ...undelivered, attempts: { lt: MAX_OUTBOX_ATTEMPTS } },
      }),
      this.db.client.outboxEvent.count({
        where: {
          ...undelivered,
          attempts: { gt: 0, lt: MAX_OUTBOX_ATTEMPTS },
        },
      }),
      this.db.client.outboxEvent.count({
        where: { ...undelivered, attempts: { gte: MAX_OUTBOX_ATTEMPTS } },
      }),
      this.db.client.outboxEvent.findFirst({
        where: { ...undelivered, attempts: { lt: MAX_OUTBOX_ATTEMPTS } },
        orderBy: { occurredAt: 'asc' },
        select: { occurredAt: true },
      }),
    ]);
    return {
      pending,
      retrying,
      failed,
      oldestPendingAt: oldest?.occurredAt ?? null,
    };
  }

  async markPublished(id: string, at: Date): Promise<void> {
    await this.db.client.outboxEvent.update({
      where: { id },
      data: { publishedAt: at },
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.db.client.outboxEvent.update({
      where: { id },
      data: { attempts: { increment: 1 }, lastError: error.slice(0, 1000) },
    });
  }
}
