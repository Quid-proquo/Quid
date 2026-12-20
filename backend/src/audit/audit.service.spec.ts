import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AUDIT_ACTIONS, AuditService } from './audit.service';

describe('AuditService', () => {
  let service: AuditService;
  const prisma = {
    auditEntry: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new AuditService(prisma as unknown as PrismaService);
  });

  it.each(AUDIT_ACTIONS)('appends an entry for %s', async (action) => {
    prisma.auditEntry.create.mockResolvedValue({ id: 'audit-1' });

    await service.record({
      actor: 'GACTOR',
      action,
      targetType: 'submission',
      targetId: 'target-1',
      before: { status: 'PENDING' },
      after: { status: 'APPROVED' },
      context: { ip: '192.0.2.1', userAgent: 'test-agent' },
    });

    expect(prisma.auditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actor: 'GACTOR',
        action,
        targetType: 'submission',
        targetId: 'target-1',
        before: { status: 'PENDING' },
        after: { status: 'APPROVED' },
        ip: '192.0.2.1',
        userAgent: 'test-agent',
      }),
    });
  });

  it('redacts fields that are not in the per-target allowlist', async () => {
    prisma.auditEntry.create.mockResolvedValue({ id: 'audit-1' });

    await service.record({
      actor: 'GOWNER',
      action: 'webhook.rotate_secret',
      targetType: 'webhook',
      targetId: 'hook-1',
      before: {
        id: 'hook-1',
        url: 'https://example.com/hook',
        secretHash: 'old-hash',
        secret: 'old-secret',
      },
      after: {
        id: 'hook-1',
        url: 'https://example.com/hook',
        secretHash: 'new-hash',
        secret: 'new-secret',
      },
    });

    expect(prisma.auditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        before: { id: 'hook-1', url: 'https://example.com/hook' },
        after: { id: 'hook-1', url: 'https://example.com/hook' },
      }),
    });
    const saved = prisma.auditEntry.create.mock.calls[0][0].data;
    expect(JSON.stringify(saved.before)).not.toMatch(/secret|hash/i);
    expect(JSON.stringify(saved.after)).not.toMatch(/secret|hash/i);
  });

  it('removes credentials and secret query parameters from webhook URLs', async () => {
    prisma.auditEntry.create.mockResolvedValue({ id: 'audit-1' });

    await service.record({
      actor: 'GOWNER',
      action: 'webhook.update',
      targetType: 'webhook',
      targetId: 'hook-1',
      after: {
        url: 'https://user:password@example.com/hook?token=private&mode=full',
      },
    });

    expect(prisma.auditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        after: { url: 'https://example.com/hook?mode=full' },
      }),
    });
  });

  it('returns a page and cursor when more rows are available', async () => {
    const rows = Array.from({ length: 26 }, (_, index) => ({
      id: `audit-${index + 1}`,
    }));
    prisma.auditEntry.findMany.mockResolvedValue(rows);

    const result = await service.list({ actor: ' GACTOR ', action: 'approve' });

    expect(prisma.auditEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { actor: 'GACTOR', action: 'approve' },
        take: 26,
      }),
    );
    expect(result.items).toHaveLength(25);
    expect(result.nextCursor).toBe('audit-25');
  });

  it('rejects an unknown cursor', async () => {
    prisma.auditEntry.findUnique.mockResolvedValue(null);

    await expect(service.list({ cursor: 'missing' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.auditEntry.findMany).not.toHaveBeenCalled();
  });

  it('propagates append failures so a failed audit write is visible', async () => {
    prisma.auditEntry.create.mockRejectedValue(new Error('database down'));

    await expect(
      service.record({
        actor: 'GACTOR',
        action: 'ban',
        targetType: 'user',
        targetId: 'GVICTIM',
      }),
    ).rejects.toThrow('database down');
  });
});
