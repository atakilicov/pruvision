import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  type Locale,
  type Notice,
  PUSH_TEXT,
  render,
} from './domain/messages.js';
import { NotificationsRepository } from './notifications.repository.js';
import { PushSender } from './push/push-sender.js';

export interface Recipient {
  userId: string;
  locale: Locale;
}

/**
 * Stores one notification per recipient in their language, then sends a
 * content-free push. Push is best effort: a failure is logged and does not
 * repeat the outbox event (which would duplicate the notifications).
 */
@Injectable()
export class NotificationDispatcher {
  private readonly logger = new Logger(NotificationDispatcher.name);

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly push: PushSender,
  ) {}

  async notify(
    institutionId: string,
    recipients: Recipient[],
    notice: Notice,
    refs: Record<string, string> = {},
  ): Promise<void> {
    if (recipients.length === 0) return;
    const created = await this.notifications.createMany(
      recipients.map((recipient) => ({
        institutionId,
        userId: recipient.userId,
        type: notice.type,
        data: {
          ...render(notice, recipient.locale),
          ...refs,
        } as Prisma.InputJsonValue,
      })),
    );
    try {
      const locales = new Map(recipients.map((r) => [r.userId, r.locale]));
      const byUser = new Map(created.map((n) => [n.userId, n.id]));
      const tokens = await this.notifications.pushTokens([...byUser.keys()]);
      const { invalidTokens } = await this.push.send(
        tokens.map((t) => ({
          token: t.token,
          platform: t.platform,
          notificationId: byUser.get(t.userId)!,
          ...PUSH_TEXT[locales.get(t.userId) ?? 'TR'],
        })),
      );
      await this.notifications.deleteTokens(invalidTokens);
    } catch (error) {
      this.logger.warn(`Push delivery failed: ${String(error)}`);
    }
  }
}
