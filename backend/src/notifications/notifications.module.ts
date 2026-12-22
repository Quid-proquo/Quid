import { Global, Module } from '@nestjs/common';
import { InAppChannel } from './in-app.channel';
import { NotificationsService } from './notifications.service';
import { WebhookChannel } from './webhook.channel';
import { NotificationsController } from './notifications.controller';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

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
  imports: [AuthModule, PrismaModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, InAppChannel, WebhookChannel],
  exports: [NotificationsService],
})
export class NotificationsModule {}
