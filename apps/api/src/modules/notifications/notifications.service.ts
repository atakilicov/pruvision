import { Injectable } from '@nestjs/common';
import type { Notification } from '../../generated/prisma/client.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../shared/pagination/cursor-page.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import { Clock } from '../../shared/time/clock.js';
import { NotificationsRepository } from './notifications.repository.js';

/** The caller's notifications in the selected institution (S07) and push registration. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(filter: {
    limit: number;
    cursor?: string;
    unreadOnly?: boolean;
  }): Promise<CursorPage<Notification>> {
    const { userId, institutionId } = this.caller();
    return toCursorPage(
      await this.notifications.page(userId, institutionId, filter),
      filter.limit,
    );
  }

  unreadCount(): Promise<number> {
    const { userId, institutionId } = this.caller();
    return this.notifications.unreadCount(userId, institutionId);
  }

  async markRead(id: string): Promise<void> {
    const { userId } = this.caller();
    if (!(await this.notifications.find(userId, id))) {
      throw DomainError.notFound(
        'NOTIFICATION_NOT_FOUND',
        'Notification not found',
        { id },
      );
    }
    await this.notifications.markRead(userId, id, this.clock.now());
  }

  markAllRead(): Promise<number> {
    const { userId, institutionId } = this.caller();
    return this.notifications.markAllRead(
      userId,
      institutionId,
      this.clock.now(),
    );
  }

  savePushToken(token: string, platform: 'IOS' | 'ANDROID'): Promise<void> {
    return this.notifications.savePushToken(
      this.tenant.user.userId,
      token,
      platform,
      this.clock.now(),
    );
  }

  deletePushToken(token: string): Promise<void> {
    return this.notifications.deletePushToken(this.tenant.user.userId, token);
  }

  private caller() {
    return {
      userId: this.tenant.user.userId,
      institutionId: this.tenant.institutionId,
    };
  }
}
