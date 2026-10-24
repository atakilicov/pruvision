import type { Notification } from '../../../generated/prisma/client.js';

export class NotificationResponse {
  id: string;
  type:
    | 'RECORD_VERIFIED'
    | 'REVIEW_REQUIRED'
    | 'REVIEW_DECIDED'
    | 'SESSION_CANCELLED'
    | 'SESSION_MOVED'
    | 'DEVICE_ALERT'
    | 'INVITATION';
  title: string;
  body: string;
  /** IDs to open the related screen: sessionId, recordId, courseId or deviceId. */
  refs: Record<string, string>;
  readAt: Date | null;
  createdAt: Date;

  static from(notification: Notification): NotificationResponse {
    const { title, body, ...refs } = notification.data as Record<
      string,
      string
    >;
    return {
      id: notification.id,
      type: notification.type,
      title,
      body,
      refs,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    };
  }
}

export class NotificationPageResponse {
  items: NotificationResponse[];
  nextCursor: string | null;
}

export class UnreadCountResponse {
  unread: number;
}
