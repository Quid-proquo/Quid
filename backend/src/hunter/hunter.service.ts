import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SubmissionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditRequestContext, AuditService } from '../audit/audit.service';
import {
  createdAtCursorFilter,
  paginate,
  type CursorPageQueryDto,
} from '../common/pagination/pagination';
import type { HunterSubmissionFilter } from './dto/hunter-submissions-query.dto';

/**
 * Hunter-scoped reads. Issue #327: backs the "My Submissions" screen with real
 * submission records instead of the placeholder route.
 */
@Injectable()
export class HunterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * All submissions submitted by this hunter, newest first, with enough of the
   * mission attached for the UI to render a status list that links back to the
   * quest (title, reward, current mission state).
   */
  async getMySubmissions(
    hunterAddress: string,
    query?: CursorPageQueryDto & { status?: HunterSubmissionFilter },
  ): Promise<unknown> {
    const where = {
      hunterAddress,
      ...(query?.status && query.status !== 'DISPUTED'
        ? { status: query.status }
        : {}),
      ...(query?.status === 'DISPUTED' ? { disputes: { some: {} } } : {}),
    };
    const include = {
      mission: {
        select: {
          id: true,
          title: true,
          status: true,
          rewardToken: true,
          rewardAmount: true,
          ownerAddress: true,
        },
      },
    } as const;

    if (!query || (!query.cursor && !query.limit)) {
      return this.prisma.submission.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include,
      });
    }

    const [page, totalCount] = await Promise.all([
      paginate(
        query,
        (submission) => submission.createdAt.toISOString(),
        ({ take, after }) => {
          const cursorFilter = createdAtCursorFilter(after, 'desc');
          return this.prisma.submission.findMany({
            where: {
              ...where,
              ...(cursorFilter ? { AND: [cursorFilter] } : {}),
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take,
            include,
          });
        },
      ),
      this.prisma.submission.count({ where }),
    ]);

    return { ...page, totalCount };
  }

  async getClaimables(hunterAddress: string): Promise<unknown> {
    const submissions = await this.prisma.submission.findMany({
      where: { hunterAddress, status: SubmissionStatus.APPROVED },
      orderBy: { updatedAt: 'desc' },
      include: {
        mission: {
          select: {
            title: true,
            rewardToken: true,
            rewardAmount: true,
          },
        },
      },
    });

    return submissions.map((submission) => ({
      submissionId: submission.id,
      missionTitle: submission.mission.title,
      amount: submission.mission.rewardAmount,
      asset: submission.mission.rewardToken || 'XLM',
      approvedAt: submission.updatedAt.toISOString(),
    }));
  }

  async claimSubmission(
    hunterAddress: string,
    submissionId: string,
    context?: AuditRequestContext,
  ): Promise<unknown> {
    const submission = await this.prisma.submission.findFirst({
      where: { id: submissionId, hunterAddress },
      include: {
        mission: {
          select: {
            rewardToken: true,
            rewardAmount: true,
          },
        },
      },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found for this hunter.');
    }
    if (submission.status !== SubmissionStatus.APPROVED) {
      throw new BadRequestException(
        'Only approved submissions can be claimed.',
      );
    }

    const amount = Number(submission.mission.rewardAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('This mission has no claimable reward.');
    }

    const seedKey = `claim:${submissionId}`;
    const cashout = await this.prisma.cashout.upsert({
      where: { seedKey },
      create: {
        seedKey,
        hunterAddress,
        amount: submission.mission.rewardAmount,
        asset: submission.mission.rewardToken || 'XLM',
        status: 'PENDING',
      },
      update: {},
    });
    await this.audit.record({
      actor: hunterAddress,
      action: 'cashout.initiate',
      targetType: 'cashout',
      targetId: cashout.id,
      after: cashout,
      context,
    });
    return cashout;
  }
}
