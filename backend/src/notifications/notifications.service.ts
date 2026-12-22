import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { Subject } from 'rxjs';

import { PrismaService } from '../prisma/prisma.service';
import {
  NotificationChannel,
  NotificationEnvelope,
  NotificationType,
} from './notification-channel';
import { InAppChannel } from './in-app.channel';
import { WebhookChannel } from './webhook.channel';
import {
  createdAtCursorFilter,
  paginate,
  type CursorPageQueryDto,
} from '../common/pagination/pagination';

export type { NotificationType };

interface SubmissionAlertRow {
  submissionId: string;
  missionId: string;
  hunterAddress: string;
  missionTitle: string;
  rewardAmount: string;
  rewardToken: string;
  rejectionReason: string | null;
  hunterEmail: string | null;
}

const MAX_DISPATCH_ATTEMPTS = 5;

/** Per-user RxJS subjects used by the SSE stream service. */
const userSubjects = new Map<string, Subject<NotificationEnvelope>>();

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  private readonly channels: NotificationChannel[];

  constructor(
    private readonly prisma: PrismaService,
    inAppChannel: InAppChannel,
    webhookChannel: WebhookChannel,
  ) {
    this.channels = [inAppChannel, webhookChannel];
  }

  // ─── Subject helpers for BE-084 SSE ───────────────────────────────────────

  /** Returns (creating if needed) the stream subject for a user. */
  getOrCreateSubject(address: string): Subject<NotificationEnvelope> {
    let subject = userSubjects.get(address);
    if (!subject) {
      subject = new Subject<NotificationEnvelope>();
      userSubjects.set(address, subject);
    }
    return subject;
  }

  /** Publish an envelope onto the in-memory pub/sub bus. */
  publishToStream(envelope: NotificationEnvelope): void {
    const subject = userSubjects.get(envelope.recipientAddress);
    if (subject) {
      subject.next(envelope);
    }
  }

  // ─── Existing alert helpers ────────────────────────────────────────────────

  /**
   * Issue #314: queue a "you were paid" alert for a hunter.
   *
   * Returns `null` when there is no matching submission row, which is the
   * normal case for an on-chain event that has not been indexed yet. Never
   * throws: the indexer must not die because a notification could not be
   * recorded.
   */
  async notifySubmissionPaid(
    missionId: string,
    hunterAddress: string,
  ): Promise<string | null> {
    return this.queueAlert(missionId, hunterAddress, 'SUBMISSION_PAID');
  }

  /**
   * Issue #314: queue a "your submission was rejected" alert for a hunter,
   * carrying the reason the creator gave so the hunter does not have to open
   * the mission to find out why.
   */
  async notifySubmissionRejected(
    missionId: string,
    hunterAddress: string,
  ): Promise<string | null> {
    return this.queueAlert(missionId, hunterAddress, 'SUBMISSION_REJECTED');
  }

  /**
   * FE-042: queue a "a mission you saved closes soon" reminder. Returns the
   * notification id, or `null` when it could not be recorded (never throws, so
   * one bad row cannot stop the reminder job).
   */
  async notifyMissionDeadline(input: {
    recipientAddress: string;
    missionId: string;
    missionTitle: string;
    deadline: Date;
  }): Promise<string | null> {
    try {
      const subject = `Closing soon: ${input.missionTitle}`;
      const body = `"${input.missionTitle}", a mission you saved, closes at ${input.deadline.toISOString()}. Submit before the deadline to be eligible.`;

      const notification = await this.prisma.notification.create({
        data: {
          recipientAddress: input.recipientAddress,
          type: 'MISSION_DEADLINE_REMINDER',
          subject,
          body,
          missionId: input.missionId,
          payload: {
            missionId: input.missionId,
            missionTitle: input.missionTitle,
            deadline: input.deadline.toISOString(),
            type: 'MISSION_DEADLINE_REMINDER',
          },
        },
        select: { id: true },
      });

      await this.prisma.notificationDelivery.createMany({
        data: this.channels
          .filter((channel) => channel.isEnabled())
          .map((channel) => ({
            notificationId: notification.id,
            channel: channel.name,
          })),
      });

      return notification.id;
    } catch (error) {
      this.logger.error(
        `Failed to queue deadline reminder for ${input.recipientAddress} on mission ${input.missionId}: ${this.describe(error)}`,
      );
      return null;
    }
  }

  // ─── BE-083: lifecycle notification helpers ────────────────────────────────

  /**
   * BE-083: queue a "new report received" alert for a mission creator.
   * Uses an idempotency key so a replay of the same submission does not
   * create a duplicate notification.
   */
  async notifySubmissionReceived(
    missionId: string,
    hunterAddress: string,
    creatorAddress: string,
    missionTitle: string,
    idempotencyKey?: string,
  ): Promise<string | null> {
    return this.queueGenericAlert({
      recipientAddress: creatorAddress,
      type: 'SUBMISSION_RECEIVED',
      subject: `New report: ${missionTitle}`,
      body: `A new report has been submitted to your mission "${missionTitle}" by ${hunterAddress}.`,
      missionId,
      payload: {
        missionId,
        hunterAddress,
        missionTitle,
        creatorAddress,
        type: 'SUBMISSION_RECEIVED',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "proof verified" alert for the hunter. */
  async notifyProofVerified(
    missionId: string,
    hunterAddress: string,
    missionTitle: string,
    idempotencyKey?: string,
  ): Promise<string | null> {
    return this.queueGenericAlert({
      recipientAddress: hunterAddress,
      type: 'PROOF_VERIFIED',
      subject: `Proof verified: ${missionTitle}`,
      body: `Your proof of work for "${missionTitle}" has been verified.`,
      missionId,
      payload: {
        missionId,
        hunterAddress,
        missionTitle,
        type: 'PROOF_VERIFIED',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "proof rejected" alert for the hunter. */
  async notifyProofRejected(
    missionId: string,
    hunterAddress: string,
    missionTitle: string,
    verdict: string | null,
    idempotencyKey?: string,
  ): Promise<string | null> {
    const reason = verdict ? ` Reason: ${verdict}` : '';
    return this.queueGenericAlert({
      recipientAddress: hunterAddress,
      type: 'PROOF_REJECTED',
      subject: `Proof rejected: ${missionTitle}`,
      body: `Your proof of work for "${missionTitle}" was rejected.${reason}`,
      missionId,
      payload: {
        missionId,
        hunterAddress,
        missionTitle,
        verdict,
        type: 'PROOF_REJECTED',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "dispute opened" alert. */
  async notifyDisputeOpened(
    missionId: string,
    submissionId: string,
    recipientAddress: string,
    missionTitle: string,
    idempotencyKey?: string,
  ): Promise<string | null> {
    return this.queueGenericAlert({
      recipientAddress,
      type: 'DISPUTE_OPENED',
      subject: `Dispute opened: ${missionTitle}`,
      body: `A dispute has been opened for a submission on mission "${missionTitle}".`,
      missionId,
      submissionId,
      payload: {
        missionId,
        submissionId,
        recipientAddress,
        missionTitle,
        type: 'DISPUTE_OPENED',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "dispute resolved" alert. */
  async notifyDisputeResolved(
    missionId: string,
    submissionId: string,
    recipientAddress: string,
    missionTitle: string,
    resolution: string | null,
    idempotencyKey?: string,
  ): Promise<string | null> {
    const resolutionNote = resolution ? ` Resolution: ${resolution}` : '';
    return this.queueGenericAlert({
      recipientAddress,
      type: 'DISPUTE_RESOLVED',
      subject: `Dispute resolved: ${missionTitle}`,
      body: `The dispute for a submission on mission "${missionTitle}" has been resolved.${resolutionNote}`,
      missionId,
      submissionId,
      payload: {
        missionId,
        submissionId,
        recipientAddress,
        missionTitle,
        resolution,
        type: 'DISPUTE_RESOLVED',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "mission expiring soon" alert for a hunter or creator. */
  async notifyMissionExpiring(
    missionId: string,
    recipientAddress: string,
    missionTitle: string,
    expiresAt: Date,
    idempotencyKey?: string,
  ): Promise<string | null> {
    return this.queueGenericAlert({
      recipientAddress,
      type: 'MISSION_EXPIRING',
      subject: `Mission expiring soon: ${missionTitle}`,
      body: `The mission "${missionTitle}" expires at ${expiresAt.toISOString()}.`,
      missionId,
      payload: {
        missionId,
        recipientAddress,
        missionTitle,
        expiresAt: expiresAt.toISOString(),
        type: 'MISSION_EXPIRING',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "tip received" alert for the hunter. */
  async notifyTipReceived(
    recipientAddress: string,
    missionTitle: string,
    amount: string,
    token: string,
    idempotencyKey?: string,
  ): Promise<string | null> {
    return this.queueGenericAlert({
      recipientAddress,
      type: 'TIP_RECEIVED',
      subject: `Tip received: ${missionTitle}`,
      body: `You received a tip of ${amount} ${token} for your work on "${missionTitle}".`,
      payload: {
        recipientAddress,
        missionTitle,
        amount,
        token,
        type: 'TIP_RECEIVED',
      },
      idempotencyKey,
    });
  }

  /** BE-083: queue a "badge earned" alert for the hunter. */
  async notifyBadgeEarned(
    recipientAddress: string,
    badgeName: string,
    idempotencyKey?: string,
  ): Promise<string | null> {
    return this.queueGenericAlert({
      recipientAddress,
      type: 'BADGE_EARNED',
      subject: `Badge earned: ${badgeName}`,
      body: `Congratulations! You have earned the "${badgeName}" badge.`,
      payload: {
        recipientAddress,
        badgeName,
        type: 'BADGE_EARNED',
      },
      idempotencyKey,
    });
  }

  // ─── Dispatch ─────────────────────────────────────────────────────────────

  /**
   * Issue #314 acceptance criterion "failures do not crash indexer": every
   * per-delivery error is swallowed and recorded, so a dead webhook can never
   * fail the surrounding indexer tick.
   */
  async dispatchPending(): Promise<number> {
    const pending = await this.prisma.notificationDelivery.findMany({
      where: {
        status: 'PENDING',
        attempts: { lt: MAX_DISPATCH_ATTEMPTS },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
      include: { notification: true },
    });

    let delivered = 0;

    for (const delivery of pending) {
      const channel = this.channels.find(
        (candidate) => candidate.name === delivery.channel,
      );

      if (!channel) {
        await this.markFailed(
          delivery.id,
          delivery.attempts,
          `No channel registered for ${delivery.channel}`,
        );
        continue;
      }

      if (!channel.isEnabled()) {
        // Leave the row pending: a channel that is simply not configured yet
        // should pick the alert up once the operator sets the env var.
        this.logger.debug(
          `Skipping ${delivery.channel} delivery ${delivery.id}: channel not configured`,
        );
        continue;
      }

      try {
        const envelope = this.toEnvelope(delivery.notification);
        await channel.deliver(envelope);
        // Publish to SSE stream after successful delivery
        this.publishToStream(envelope);
        await this.prisma.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'SENT',
            attempts: { increment: 1 },
            deliveredAt: new Date(),
            lastError: null,
          },
        });
        delivered += 1;
      } catch (error) {
        await this.markFailed(
          delivery.id,
          delivery.attempts,
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    return delivered;
  }

  /** Cron entrypoint for {@link dispatchPending}. */
  @Cron(CronExpression.EVERY_10_SECONDS)
  async dispatchPendingOnCron(): Promise<void> {
    try {
      const delivered = await this.dispatchPending();

      if (delivered > 0) {
        this.logger.log(`Delivered ${delivered} queued notification(s)`);
      }
    } catch (error) {
      this.logger.error(
        `Notification dispatch tick failed: ${this.describe(error)}`,
      );
    }
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  private async queueAlert(
    missionId: string,
    hunterAddress: string,
    type: NotificationType,
  ): Promise<string | null> {
    try {
      const row = await this.prisma.submission.findUnique({
        where: { missionId_hunterAddress: { missionId, hunterAddress } },
        select: {
          id: true,
          missionId: true,
          hunterAddress: true,
          rejectionReason: true,
          mission: {
            select: {
              title: true,
              rewardAmount: true,
              rewardToken: true,
            },
          },
          hunter: { select: { email: true } },
        },
      });

      if (!row) {
        this.logger.warn(
          `No submission for mission ${missionId} and hunter ${hunterAddress}; skipping ${type} alert`,
        );
        return null;
      }

      const alert: SubmissionAlertRow = {
        submissionId: row.id,
        missionId: row.missionId,
        hunterAddress: row.hunterAddress,
        missionTitle: row.mission.title,
        rewardAmount: row.mission.rewardAmount,
        rewardToken: row.mission.rewardToken,
        rejectionReason: row.rejectionReason,
        hunterEmail: row.hunter.email,
      };

      const { subject, body } = this.renderAlert(type, alert);

      const notification = await this.prisma.notification.create({
        data: {
          recipientAddress: row.hunterAddress,
          type,
          subject,
          body,
          missionId: row.missionId,
          submissionId: row.id,
          payload: this.buildPayload(type, alert),
        },
        select: { id: true },
      });

      await this.prisma.notificationDelivery.createMany({
        data: this.channels
          .filter((channel) => channel.isEnabled())
          .map((channel) => ({
            notificationId: notification.id,
            channel: channel.name,
          })),
      });

      this.logger.log(
        `Queued ${type} alert ${notification.id} for ${row.hunterAddress}`,
      );

      return notification.id;
    } catch (error) {
      this.logger.error(
        `Failed to queue ${type} alert for ${hunterAddress} on mission ${missionId}: ${this.describe(error)}`,
      );
      return null;
    }
  }

  private async queueGenericAlert(input: {
    recipientAddress: string;
    type: NotificationType;
    subject: string;
    body: string;
    missionId?: string;
    submissionId?: string;
    payload: Prisma.InputJsonValue;
    idempotencyKey?: string;
  }): Promise<string | null> {
    try {
      // Idempotency: skip if a notification with this key already exists.
      if (input.idempotencyKey) {
        const existing = await this.prisma.notification.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          select: { id: true },
        });
        if (existing) {
          this.logger.debug(
            `Skipping duplicate ${input.type} alert for ${input.recipientAddress} (idempotency key ${input.idempotencyKey})`,
          );
          return existing.id;
        }
      }

      const notification = await this.prisma.notification.create({
        data: {
          recipientAddress: input.recipientAddress,
          type: input.type,
          subject: input.subject,
          body: input.body,
          missionId: input.missionId,
          submissionId: input.submissionId,
          payload: input.payload,
          ...(input.idempotencyKey
            ? { idempotencyKey: input.idempotencyKey }
            : {}),
        },
        select: { id: true },
      });

      await this.prisma.notificationDelivery.createMany({
        data: this.channels
          .filter((channel) => channel.isEnabled())
          .map((channel) => ({
            notificationId: notification.id,
            channel: channel.name,
          })),
      });

      this.logger.log(
        `Queued ${input.type} alert ${notification.id} for ${input.recipientAddress}`,
      );

      return notification.id;
    } catch (error) {
      this.logger.error(
        `Failed to queue ${input.type} alert for ${input.recipientAddress}: ${this.describe(error)}`,
      );
      return null;
    }
  }

  private renderAlert(
    type: NotificationType,
    row: SubmissionAlertRow,
  ): { subject: string; body: string } {
    if (type === 'SUBMISSION_PAID') {
      return {
        subject: `Paid: ${row.missionTitle}`,
        body: `Your submission for "${row.missionTitle}" was accepted and ${row.rewardAmount} of ${row.rewardToken} was paid out. Your stake was returned in full.`,
      };
    }

    const reason = row.rejectionReason ? ` Reason: ${row.rejectionReason}` : '';

    return {
      subject: `Rejected: ${row.missionTitle}`,
      body: `Your submission for "${row.missionTitle}" was rejected and your stake was returned in full.${reason}`,
    };
  }

  private buildPayload(
    type: NotificationType,
    row: SubmissionAlertRow,
  ): Prisma.InputJsonValue {
    return {
      missionId: row.missionId,
      submissionId: row.submissionId,
      hunterAddress: row.hunterAddress,
      // Carried so a future email channel can address the alert without
      // re-querying, and so the webhook gets a routable recipient.
      hunterEmail: row.hunterEmail,
      missionTitle: row.missionTitle,
      rewardAmount: row.rewardAmount,
      rewardToken: row.rewardToken,
      rejectionReason: row.rejectionReason,
      type,
    };
  }

  toEnvelope(notification: {
    id: string;
    recipientAddress: string;
    type: string;
    subject: string;
    body: string;
    missionId: string | null;
    submissionId: string | null;
    payload: unknown;
  }): NotificationEnvelope {
    const payload = (notification.payload ?? {}) as Record<string, unknown>;

    return {
      notificationId: notification.id,
      recipientAddress: notification.recipientAddress,
      recipientEmail:
        typeof payload.hunterEmail === 'string' ? payload.hunterEmail : null,
      type: notification.type as NotificationEnvelope['type'],
      subject: notification.subject,
      body: notification.body,
      missionId: notification.missionId,
      submissionId: notification.submissionId,
      rejectionReason:
        typeof payload.rejectionReason === 'string'
          ? payload.rejectionReason
          : null,
      rewardAmount:
        typeof payload.rewardAmount === 'string' ? payload.rewardAmount : null,
      rewardToken:
        typeof payload.rewardToken === 'string' ? payload.rewardToken : null,
    };
  }

  private async markFailed(
    deliveryId: string,
    attempts: number,
    reason: string,
  ): Promise<void> {
    this.logger.warn(
      `Notification delivery ${deliveryId} failed on attempt ${attempts + 1}: ${reason}`,
    );

    try {
      await this.prisma.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: attempts + 1 >= MAX_DISPATCH_ATTEMPTS ? 'FAILED' : 'PENDING',
          attempts: { increment: 1 },
          lastError: reason,
        },
      });
    } catch (error) {
      this.logger.error(
        `Could not record failure for delivery ${deliveryId}: ${this.describe(error)}`,
      );
    }
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
