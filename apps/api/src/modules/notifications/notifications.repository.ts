import { Injectable } from '@nestjs/common';
import type {
  MobileOS,
  Notification,
  NotificationType,
  Prisma,
} from '../../generated/prisma/client.js';
import { Database } from '../../shared/prisma/database.js';

@Injectable()
export class NotificationsRepository {
  constructor(private readonly db: Database) {}

  createMany(
    rows: {
      institutionId: string;
      userId: string;
      type: NotificationType;
      data: Prisma.InputJsonValue;
    }[],
  ): Promise<Notification[]> {
    return this.db.client.notification.createManyAndReturn({ data: rows });
  }

  page(
    userId: string,
    institutionId: string,
    filter: { limit: number; cursor?: string; unreadOnly?: boolean },
  ) {
    return this.db.client.notification.findMany({
      where: {
        userId,
        institutionId,
        ...(filter.unreadOnly && { readAt: null }),
        ...(filter.cursor && { id: { lt: filter.cursor } }),
      },
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }

  unreadCount(userId: string, institutionId: string): Promise<number> {
    return this.db.client.notification.count({
      where: { userId, institutionId, readAt: null },
    });
  }

  async markRead(userId: string, id: string, at: Date): Promise<boolean> {
    const { count } = await this.db.client.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: at },
    });
    return count === 1;
  }

  find(userId: string, id: string) {
    return this.db.client.notification.findFirst({ where: { id, userId } });
  }

  async markAllRead(
    userId: string,
    institutionId: string,
    at: Date,
  ): Promise<number> {
    const { count } = await this.db.client.notification.updateMany({
      where: { userId, institutionId, readAt: null },
      data: { readAt: at },
    });
    return count;
  }

  /** A device token belongs to the last user who registered it (shared phones). */
  async savePushToken(
    userId: string,
    token: string,
    platform: MobileOS,
    at: Date,
  ): Promise<void> {
    await this.db.client.pushToken.upsert({
      where: { token },
      create: { userId, token, platform, lastSeenAt: at },
      update: { userId, platform, lastSeenAt: at },
    });
  }

  async deletePushToken(userId: string, token: string): Promise<void> {
    await this.db.client.pushToken.deleteMany({ where: { userId, token } });
  }

  pushTokens(userIds: string[]) {
    return this.db.client.pushToken.findMany({
      where: { userId: { in: userIds } },
    });
  }

  async deleteTokens(tokens: string[]): Promise<void> {
    if (tokens.length > 0)
      await this.db.client.pushToken.deleteMany({
        where: { token: { in: tokens } },
      });
  }
}
