import nodemailer, { type Transporter } from 'nodemailer';
import { Mailer, type MailMessage } from './mailer.js';

/** SMTP delivery, e.g. SMTP_URL=smtps://user:pass@smtp.example.edu.tr:465 (data stays in Turkey, NFR-L2). */
export class SmtpMailer extends Mailer {
  private readonly transport: Transporter;

  constructor(
    url: string,
    private readonly from: string,
  ) {
    super();
    this.transport = nodemailer.createTransport(url);
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}
