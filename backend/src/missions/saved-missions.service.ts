import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/** How long before a saved mission's deadline the reminder is sent. */
export const DEADLINE_REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;
/** Upper bound on saved rows examined per reminder tick. */
export const REMINDER_BATCH_SIZE = 500;
/** Statuses for which a reminder still makes sense. */
const REMINDABLE_STATUSES = ['OPEN', 'STARTED'] as const;

/** Injectable clock so the reminder job can be tested with a fake time. */
export const SAVED_MISSIONS_CLOCK = Symbol('SAVED_MISSIONS_CLOCK');
export type Clock = () => Date;

/**
 * Parse `Mission.expiresAt` (a decimal unix timestamp stored as text) into a
 * Date. Values above 1e12 are treated as milliseconds, smaller ones as
 * seconds, matching what the on-chain contract and the publish DTO send.
 */
export function parseMissionDeadline(
  expiresAt: string | null | undefined,
): Date | null {
  if (!expiresAt || !/^\d+$/.test(expiresAt.trim())) return null;
  const value = Number(expiresAt.trim());
  if (!Number.isFinite(value) || value <= 0) return null;
  return new Date(value > 1e12 ? value : value * 1000);
}

function assertMissionId(missionId: string): void {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(missionId)) {
    throw new BadRequestException('Invalid mission id');
  }
}

export interface SavedMissionView {
  missionId: string;
  savedAt: string;
  mission: {
    id: string;
    title: string;
    status: string;
    rewardAmount: string;
    rewardToken: string;
    deadline: string | null;
  };
}

/**
 * FE-042: hunters' saved missions and the 24-hour deadline reminder.
 */
@Injectable()
export class SavedMissionsService {
  private readonly logger = new Logger(SavedMissionsService.name);
  private readonly now: Clock;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() @Inject(SAVED_MISSIONS_CLOCK) now?: Clock,
  ) {
    this.now = now ?? (() => new Date());
  }

  /** Save a mission. Idempotent: saving twice keeps one row. */
  async save(
    address: string,
    missionId: string,
  ): Promise<{ missionId: string; saved: true }> {
    assertMissionId(missionId);
    const mission = await this.prisma.mission.findUnique({
      where: { id: missionId },
      select: { id: true },
    });
    if (!mission) throw new NotFoundException('Mission not found');

    // The FK needs a user row; wallets that only browsed may not have one.
    await this.prisma.user.upsert({
      where: { address },
      update: {},
      create: { address },
    });

    await this.prisma.savedMission.upsert({
      where: { address_missionId: { address, missionId } },
      update: {},
      create: { address, missionId },
    });

    return { missionId, saved: true };
  }

  /** Unsave a mission. Idempotent: unsaving something not saved is fine. */
  async unsave(
    address: string,
    missionId: string,
  ): Promise<{ missionId: string; saved: false }> {
    assertMissionId(missionId);
    await this.prisma.savedMission.deleteMany({
      where: { address, missionId },
    });
    return { missionId, saved: false };
  }

  /** List a wallet's saved missions, newest first. */
  async list(address: string): Promise<SavedMissionView[]> {
    const rows = await this.prisma.savedMission.findMany({
      where: { address },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        missionId: true,
        createdAt: true,
        mission: {
          select: {
            id: true,
            title: true,
            status: true,
            rewardAmount: true,
            rewardToken: true,
            expiresAt: true,
          },
        },
      },
    });

    return rows.map((row) => ({
      missionId: row.missionId,
      savedAt: row.createdAt.toISOString(),
      mission: {
        id: row.mission.id,
        title: row.mission.title,
        status: row.mission.status,
        rewardAmount: row.mission.rewardAmount,
        rewardToken: row.mission.rewardToken,
        deadline:
          parseMissionDeadline(row.mission.expiresAt)?.toISOString() ?? null,
      },
    }));
  }

  /**
   * Queue a reminder for every saved mission whose deadline falls within the
   * next 24 hours and has not been reminded yet. Each row is marked once its
   * notification is queued, so the reminder is sent exactly once.
   */
  async sendDueReminders(): Promise<number> {
    const now = this.now();
    const rows = await this.prisma.savedMission.findMany({
      where: {
        reminderSentAt: null,
        mission: {
          expiresAt: { not: null },
          status: { in: [...REMINDABLE_STATUSES] },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: REMINDER_BATCH_SIZE,
      select: {
        id: true,
        address: true,
        missionId: true,
        mission: { select: { title: true, expiresAt: true } },
      },
    });

    let queued = 0;
    for (const row of rows) {
      const deadline = parseMissionDeadline(row.mission.expiresAt);
      if (!deadline) continue;
      const remaining = deadline.getTime() - now.getTime();
      // Past deadlines get nothing; far-off ones wait for a later tick.
      if (remaining <= 0 || remaining > DEADLINE_REMINDER_LEAD_MS) continue;

      const notificationId = await this.notifications.notifyMissionDeadline({
        recipientAddress: row.address,
        missionId: row.missionId,
        missionTitle: row.mission.title,
        deadline,
      });
      if (!notificationId) continue;

      await this.prisma.savedMission.update({
        where: { id: row.id },
        data: { reminderSentAt: now },
      });
      queued += 1;
    }

    return queued;
  }

  /** Cron entrypoint for {@link sendDueReminders}. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async sendDueRemindersOnCron(): Promise<void> {
    try {
      const queued = await this.sendDueReminders();
      if (queued > 0) this.logger.log(`Queued ${queued} deadline reminder(s)`);
    } catch (error) {
      this.logger.error(
        `Deadline reminder tick failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
