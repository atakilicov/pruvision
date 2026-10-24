import { Logger } from '@nestjs/common';

export interface PushMessage {
  token: string;
  platform: 'IOS' | 'ANDROID';
  notificationId: string;
  title: string;
  body: string;
}

/** Port for mobile push. Implementations report tokens the provider no longer accepts. */
export abstract class PushSender {
  abstract send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }>;
}

/** Development adapter: no push service configured. */
export class LogPushSender extends PushSender {
  private readonly logger = new Logger('Push');

  async send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }> {
    if (messages.length > 0)
      this.logger.log(
        `${messages.length} push message(s) not sent: no push service configured`,
      );
    return { invalidTokens: [] };
  }
}
