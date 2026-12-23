import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DisputeStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditRequestContext, AuditService } from './audit.service';

@Injectable()
export class AdminActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async banUser(
    actor: string,
    address: string,
    reason?: string,
    context?: AuditRequestContext,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { address },
      select: { address: true, role: true, bannedAt: true, banReason: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.bannedAt) throw new ConflictException('User is already banned');

    const updated = await this.prisma.user.update({
      where: { address },
      data: { bannedAt: new Date(), banReason: reason?.trim() || null },
      select: { address: true, role: true, bannedAt: true, banReason: true },
    });
    await this.audit.record({
      actor,
      action: 'ban',
      targetType: 'user',
      targetId: address,
      before: user,
      after: updated,
      context,
    });
    return updated;
  }

  async unbanUser(
    actor: string,
    address: string,
    context?: AuditRequestContext,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { address },
      select: { address: true, role: true, bannedAt: true, banReason: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (!user.bannedAt) throw new ConflictException('User is not banned');

    const updated = await this.prisma.user.update({
      where: { address },
      data: { bannedAt: null, banReason: null },
      select: { address: true, role: true, bannedAt: true, banReason: true },
    });
    await this.audit.record({
      actor,
      action: 'unban',
      targetType: 'user',
      targetId: address,
      before: user,
      after: updated,
      context,
    });
    return updated;
  }

  async dismissDispute(
    actor: string,
    disputeId: string,
    reason?: string,
    context?: AuditRequestContext,
  ) {
    const dispute = await this.prisma.dispute.findUnique({
      where: { id: disputeId },
      select: {
        id: true,
        submissionId: true,
        raisedBy: true,
        reason: true,
        status: true,
        resolution: true,
      },
    });
    if (!dispute) throw new NotFoundException('Dispute not found');
    if (
      dispute.status !== DisputeStatus.OPEN &&
      dispute.status !== DisputeStatus.UNDER_REVIEW
    ) {
      throw new ConflictException('Dispute is already closed');
    }

    const updated = await this.prisma.dispute.update({
      where: { id: disputeId },
      data: {
        status: DisputeStatus.REJECTED,
        resolution: reason?.trim() || 'Dismissed by admin',
      },
      select: {
        id: true,
        submissionId: true,
        raisedBy: true,
        reason: true,
        status: true,
        resolution: true,
      },
    });
    await this.audit.record({
      actor,
      action: 'dismiss',
      targetType: 'dispute',
      targetId: disputeId,
      before: dispute,
      after: updated,
      context,
    });
    return updated;
  }

  async setAnchorEnabled(
    actor: string,
    domain: string,
    enabled: boolean,
    context?: AuditRequestContext,
  ) {
    const anchor = await this.prisma.anchor.findUnique({
      where: { domain },
      select: { domain: true, healthy: true, enabled: true },
    });
    if (!anchor) throw new NotFoundException('Anchor not found');
    if (anchor.enabled === enabled) return anchor;

    const updated = await this.prisma.anchor.update({
      where: { domain },
      data: { enabled },
      select: { domain: true, healthy: true, enabled: true },
    });
    await this.audit.record({
      actor,
      action: 'anchor.admin',
      targetType: 'anchor',
      targetId: domain,
      before: anchor,
      after: updated,
      context,
    });
    return updated;
  }
}
