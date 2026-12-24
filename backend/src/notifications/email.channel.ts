import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  NotificationChannel,
  NotificationChannelName,
  NotificationEnvelope,
} from './notification-channel';
import { renderEmailTemplate } from './templates/email.templates';

/**
 * BE-079: email channel – delivers notifications to verified email addresses
 * via SMTP (nodemailer). The channel is disabled unless SMTP_URL and
 * EMAIL_FROM are both configured. Missing config never throws; the channel
 * simply stays offline and pending deliveries remain retryable.
 */
@Injectable()
export class EmailChannel implements NotificationChannel {
  readonly name: NotificationChannelName = 'EMAIL';

  private readonly logger = new Logger(EmailChannel.name);

  constructor(private readonly config: ConfigService) {}

  isEnabled(): boolean {
    return Boolean(this.smtpUrl()) && Boolean(this.emailFrom());
  }

  async deliver(envelope: NotificationEnvelope): Promise<void> {
    const smtpUrl = this.smtpUrl();
    const from = this.emailFrom();

    if (!smtpUrl || !from) {
      throw new Error(
        'EMAIL channel is not configured (SMTP_URL / EMAIL_FROM missing)',
      );
    }

    if (!envelope.recipientEmail) {
      // No verified email on file – skip silently (the in-app delivery
      // already handled the alert). We do not throw so the dispatcher
      // can mark this row SENT rather than leaving it retrying forever.
      this.logger.debug(
        `No verified email for ${envelope.recipientAddress}; skipping email delivery`,
      );
      return;
    }

    const { html, text } = renderEmailTemplate(envelope);

    // Lazy-require nodemailer so the channel compiles without it being a
    // hard dependency; a missing SMTP_URL keeps the channel disabled anyway.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodemailer = require('nodemailer') as {
      createTransport: (url: string) => {
        sendMail: (opts: {
          from: string;
          to: string;
          subject: string;
          text: string;
          html: string;
        }) => Promise<{ messageId: string }>;
      };
    };
    const transporter = nodemailer.createTransport(smtpUrl);

    const info = await transporter.sendMail({
      from,
      to: envelope.recipientEmail,
      subject: envelope.subject,
      text,
      html,
    });

    this.logger.debug(
      `Email delivered to ${envelope.recipientEmail}: ${String(info.messageId)}`,
    );
  }

  private smtpUrl(): string | undefined {
    const v = this.config.get<string>('SMTP_URL');
    return v && v.trim().length > 0 ? v.trim() : undefined;
  }

  private emailFrom(): string | undefined {
    const v = this.config.get<string>('EMAIL_FROM');
    return v && v.trim().length > 0 ? v.trim() : undefined;
  }
}
