import { Global, Module } from '@nestjs/common';
import { InAppChannel } from './in-app.channel';
import { NotificationsService } from './notifications.service';
import { WebhookChannel } from './webhook.channel';
import { EmailChannel } from './email.channel';
import { TelegramChannel } from './telegram.channel';
import { DiscordChannel } from './discord.channel';
import { LinkController } from './link.controller';
import { NotificationsStreamService } from './notifications-stream.service';
import { NotificationsStreamController } from './notifications-stream.controller';

/**
 * Issue #314: `@Global` because both the indexer (which emits alerts on
 * status transitions) and any future mission controller need to queue
 * notifications without each importing the module.
 *
 * BE-079: EmailChannel added.
 * BE-080: TelegramChannel, DiscordChannel, LinkController added.
 * BE-084: NotificationsStreamService, NotificationsStreamController added.
 */
@Global()
@Module({
  controllers: [LinkController, NotificationsStreamController],
  providers: [
    NotificationsService,
    InAppChannel,
    WebhookChannel,
    EmailChannel,
    TelegramChannel,
    DiscordChannel,
    NotificationsStreamService,
  ],
  exports: [NotificationsService, NotificationsStreamService],
})
export class NotificationsModule {}
