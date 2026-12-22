import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  NotificationChannel,
  NotificationChannelName,
  NotificationEnvelope,
} from './notification-channel';

/**
 * BE-080: Telegram DM channel.
 *
 * Delivers alerts to a hunter's Telegram chat via the Bot API's sendMessage
 * endpoint. The channel is disabled unless TELEGRAM_BOT_TOKEN is configured.
 * A missing token never throws; pending deliveries remain retryable.
 */
@Injectable()
export class TelegramChannel implements NotificationChannel {
  readonly name: NotificationChannelName = 'TELEGRAM';

  private readonly logger = new Logger(TelegramChannel.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.botToken());
  }

  async deliver(envelope: NotificationEnvelope): Promise<void> {
    const token = this.botToken();
    if (!token) {
      throw new Error('TELEGRAM_BOT_TOKEN is not configured');
    }

    // Look up the linked Telegram chat ID for this user.
    const link = await this.prisma.notificationLink.findUnique({
      where: {
        userAddress_channel: {
          userAddress: envelope.recipientAddress,
          channel: 'TELEGRAM',
        },
      },
      select: { externalId: true },
    });

    if (!link) {
      this.logger.debug(
        `No Telegram link for ${envelope.recipientAddress}; skipping`,
      );
      return;
    }

    const text = `*${envelope.subject}*\n\n${envelope.body}`;
    const url = `https://api.telegram.org/bot${token}/sendMessage`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: link.externalId,
        text,
        parse_mode: 'Markdown',
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Telegram API error ${response.status}: ${body}`);
    }

    this.logger.debug(
      `Telegram message sent to chat ${link.externalId} for ${envelope.recipientAddress}`,
    );
  }

  private botToken(): string | undefined {
    const v = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    return v && v.trim().length > 0 ? v.trim() : undefined;
  }
}
