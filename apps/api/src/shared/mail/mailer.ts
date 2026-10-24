import { Logger } from '@nestjs/common';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Outgoing e-mail port. */
export abstract class Mailer {
  abstract send(message: MailMessage): Promise<void>;
}

/** Development adapter: writes messages to the log instead of sending them. */
export class LogMailer extends Mailer {
  private readonly logger = new Logger('Mailer');

  async send(message: MailMessage): Promise<void> {
    this.logger.log(`To: ${message.to} | ${message.subject}\n${message.text}`);
  }
}
