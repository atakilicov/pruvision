import { Mailer, MailMessage } from '../../src/shared/mail/mailer.js';

/** Collects e-mails instead of sending them. */
export class Mailbox extends Mailer {
  readonly messages: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.messages.push(message);
  }

  lastTo(to: string): MailMessage | undefined {
    return this.messages.filter((m) => m.to === to).at(-1);
  }

  /** The token at the end of the first link in the last e-mail to `to`. */
  tokenFor(to: string): string {
    const link = this.lastTo(to)?.text.match(/https?:\/\/\S+/)?.[0];
    const token = link?.split(/[/=]/).at(-1);
    if (!token) throw new Error(`No link in the last e-mail to ${to}`);
    return token;
  }
}
