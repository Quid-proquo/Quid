import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  NotificationChannel,
  NotificationChannelName,
  NotificationEnvelope,
} from './notification-channel';

/**
 * BE-080: Discord DM channel.
 *
 * Delivers alerts as Discord DMs via the bot REST API. The channel is
 * disabled unless DISCORD_BOT_TOKEN is configured. Missing token never
 * throws; pending deliveries remain retryable.
 */
@Injectable()
export class DiscordChannel implements NotificationChannel {
  readonly name: NotificationChannelName = 'DISCORD';

  private readonly logger = new Logger(DiscordChannel.name);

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
      throw new Error('DISCORD_BOT_TOKEN is not configured');
    }

    // Look up the linked Discord user ID for this wallet.
    const link = await this.prisma.notificationLink.findUnique({
      where: {
        userAddress_channel: {
          userAddress: envelope.recipientAddress,
          channel: 'DISCORD',
        },
      },
      select: { externalId: true },
    });

    if (!link) {
      this.logger.debug(
        `No Discord link for ${envelope.recipientAddress}; skipping`,
      );
      return;
    }

    const headers = {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
    };

    // Open a DM channel with the user.
    const dmResponse = await fetch(
      'https://discord.com/api/v10/users/@me/channels',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ recipient_id: link.externalId }),
      },
    );

    if (!dmResponse.ok) {
      const body = await dmResponse.text().catch(() => '');
      throw new Error(
        `Discord create DM channel error ${dmResponse.status}: ${body}`,
      );
    }

    const dmChannel = (await dmResponse.json()) as { id: string };

    // Send the message.
    const content = `**${envelope.subject}**\n\n${envelope.body}`;
    const msgResponse = await fetch(
      `https://discord.com/api/v10/channels/${dmChannel.id}/messages`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ content }),
      },
    );

    if (!msgResponse.ok) {
      const body = await msgResponse.text().catch(() => '');
      throw new Error(
        `Discord send message error ${msgResponse.status}: ${body}`,
      );
    }

    this.logger.debug(
      `Discord DM sent to user ${link.externalId} for ${envelope.recipientAddress}`,
    );
  }

  private botToken(): string | undefined {
    const v = this.config.get<string>('DISCORD_BOT_TOKEN');
    return v && v.trim().length > 0 ? v.trim() : undefined;
  }
}
