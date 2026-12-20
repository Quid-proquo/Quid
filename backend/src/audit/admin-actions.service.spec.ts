import { ConflictException, NotFoundException } from '@nestjs/common';
import { DisputeStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from './audit.service';
import { AdminActionsService } from './admin-actions.service';

describe('AdminActionsService', () => {
  const prisma: any = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    dispute: { findUnique: jest.fn(), update: jest.fn() },
    anchor: { findUnique: jest.fn(), update: jest.fn() },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  let service: AdminActionsService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new AdminActionsService(
      prisma as PrismaService,
      audit as unknown as AuditService,
    );
  });

  it('bans a user and records before and after state', async () => {
    const before = {
      address: 'GTARGET',
      role: UserRole.EARNER,
      bannedAt: null,
      banReason: null,
    };
    const after = {
      ...before,
      bannedAt: new Date('2026-12-20T00:00:00Z'),
      banReason: 'Abuse',
    };
    prisma.user.findUnique.mockResolvedValue(before);
    prisma.user.update.mockResolvedValue(after);

    await expect(
      service.banUser('GADMIN', 'GTARGET', ' Abuse '),
    ).resolves.toEqual(after);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { address: 'GTARGET' },
        data: { bannedAt: expect.any(Date), banReason: 'Abuse' },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: 'GADMIN',
        action: 'ban',
        targetType: 'user',
        before,
        after,
      }),
    );
  });

  it('rejects attempts to ban a missing or already banned user', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.banUser('GADMIN', 'MISSING')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.user.findUnique.mockResolvedValueOnce({ bannedAt: new Date() });
    await expect(service.banUser('GADMIN', 'GTARGET')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('unbans a user and records the action', async () => {
    const before = {
      address: 'GTARGET',
      role: UserRole.EARNER,
      bannedAt: new Date('2026-12-19T00:00:00Z'),
      banReason: 'Abuse',
    };
    const after = { ...before, bannedAt: null, banReason: null };
    prisma.user.findUnique.mockResolvedValue(before);
    prisma.user.update.mockResolvedValue(after);

    await expect(service.unbanUser('GADMIN', 'GTARGET')).resolves.toEqual(
      after,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'unban', before, after }),
    );
  });

  it('rejects attempts to unban a missing or active user', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.unbanUser('GADMIN', 'MISSING')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.user.findUnique.mockResolvedValueOnce({ bannedAt: null });
    await expect(service.unbanUser('GADMIN', 'GTARGET')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('dismisses an open dispute and records the resolution', async () => {
    const before = {
      id: 'dispute-1',
      submissionId: 'submission-1',
      raisedBy: 'GHUNTER',
      reason: 'Incorrect rejection',
      status: DisputeStatus.OPEN,
      resolution: null,
    };
    const after = {
      ...before,
      status: DisputeStatus.REJECTED,
      resolution: 'No policy violation',
    };
    prisma.dispute.findUnique.mockResolvedValue(before);
    prisma.dispute.update.mockResolvedValue(after);

    await expect(
      service.dismissDispute('GADMIN', 'dispute-1', 'No policy violation'),
    ).resolves.toEqual(after);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'dismiss',
        targetType: 'dispute',
        before,
        after,
      }),
    );
  });

  it('rejects missing and already closed disputes', async () => {
    prisma.dispute.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.dismissDispute('GADMIN', 'missing'),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.dispute.findUnique.mockResolvedValueOnce({
      status: DisputeStatus.RESOLVED,
    });
    await expect(
      service.dismissDispute('GADMIN', 'dispute-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.dispute.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('enables or disables a known anchor and records the change', async () => {
    const before = { domain: 'anchor.example', healthy: true, enabled: true };
    const after = { ...before, enabled: false };
    prisma.anchor.findUnique.mockResolvedValue(before);
    prisma.anchor.update.mockResolvedValue(after);

    await expect(
      service.setAnchorEnabled('GADMIN', 'anchor.example', false),
    ).resolves.toEqual(after);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'anchor.admin',
        targetType: 'anchor',
        before,
        after,
      }),
    );
  });

  it('rejects missing anchors and skips an unchanged setting', async () => {
    prisma.anchor.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.setAnchorEnabled('GADMIN', 'missing.example', false),
    ).rejects.toBeInstanceOf(NotFoundException);

    const anchor = { domain: 'anchor.example', healthy: true, enabled: true };
    prisma.anchor.findUnique.mockResolvedValueOnce(anchor);
    await expect(
      service.setAnchorEnabled('GADMIN', 'anchor.example', true),
    ).resolves.toEqual(anchor);
    expect(prisma.anchor.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});
