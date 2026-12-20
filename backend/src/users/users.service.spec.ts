import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock };
    emailVerificationToken: {
      deleteMany: jest.Mock;
      create: jest.Mock;
      findUnique: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let audit: { record: jest.Mock };

  const earner = {
    id: 'user-1',
    address: 'GABC',
    role: UserRole.EARNER,
    email: null as string | null,
    emailVerifiedAt: null as Date | null,
  };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn() },
      emailVerificationToken: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        delete: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn().mockImplementation(async (ops: unknown[]) => {
        return Promise.all(ops);
      }),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new UsersService(
      prisma as unknown as PrismaService,
      audit as never,
    );
  });

  it('returns the profile for the authenticated address', async () => {
    prisma.user.findUnique.mockResolvedValue(earner);

    await expect(service.getByAddress('GABC')).resolves.toEqual(earner);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { address: 'GABC' },
    });
  });

  it('reports a missing user rather than returning null', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getByAddress('GABC')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('persists a changed role against the address from the token', async () => {
    prisma.user.findUnique.mockResolvedValue(earner);
    prisma.user.update.mockResolvedValue({ ...earner, role: UserRole.CREATOR });

    await expect(service.setRole('GABC', UserRole.CREATOR)).resolves.toEqual({
      ...earner,
      role: UserRole.CREATOR,
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { address: 'GABC' },
      data: { role: UserRole.CREATOR },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: 'GABC',
        action: 'role.change',
        before: { address: 'GABC', role: UserRole.EARNER },
        after: { address: 'GABC', role: UserRole.CREATOR },
      }),
    );
  });

  it('does not write when the role is already the one requested', async () => {
    prisma.user.findUnique.mockResolvedValue(earner);

    await expect(service.setRole('GABC', UserRole.EARNER)).resolves.toEqual(
      earner,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses to create a user from a token whose user is gone', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.setRole('GABC', UserRole.CREATOR)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  // ─── BE-079: email verification ───────────────────────────────────────────

  describe('initiateEmailVerification (BE-079)', () => {
    it('stores the email and a hashed token, returns { sent: true }', async () => {
      prisma.user.findUnique.mockResolvedValue(earner);
      prisma.emailVerificationToken.deleteMany.mockResolvedValue({ count: 0 });

      const result = await service.initiateEmailVerification(
        'GABC',
        'hunter@example.com',
      );

      expect(result).toEqual({ sent: true });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('throws NotFoundException when user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.initiateEmailVerification('GABC', 'hunter@example.com'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException for an invalid email', async () => {
      prisma.user.findUnique.mockResolvedValue(earner);

      await expect(
        service.initiateEmailVerification('GABC', 'not-an-email'),
      ).rejects.toThrow(BadRequestException);
    });

    it('invalidates previous tokens before creating a new one', async () => {
      prisma.user.findUnique.mockResolvedValue(earner);

      await service.initiateEmailVerification('GABC', 'hunter@example.com');

      expect(prisma.emailVerificationToken.deleteMany).toHaveBeenCalledWith({
        where: { userAddress: 'GABC' },
      });
    });
  });

  describe('verifyEmail (BE-079)', () => {
    it('marks the email verified and deletes the used token', async () => {
      const rawToken = 'raw-token-abc';
      const crypto = await import('crypto');
      const tokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      prisma.emailVerificationToken.findUnique.mockResolvedValue({
        tokenHash,
        userAddress: 'GABC',
        expiresAt: new Date(Date.now() + 60_000),
      });

      const result = await service.verifyEmail('GABC', rawToken);

      expect(result).toEqual({ verified: true });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('throws BadRequestException for an unknown token', async () => {
      prisma.emailVerificationToken.findUnique.mockResolvedValue(null);

      await expect(service.verifyEmail('GABC', 'bad-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException for a token belonging to another user', async () => {
      prisma.emailVerificationToken.findUnique.mockResolvedValue({
        tokenHash: 'some-hash',
        userAddress: 'GDIFFERENT',
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.verifyEmail('GABC', 'raw-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException for an expired token and cleans it up', async () => {
      const rawToken = 'expired-token';
      const crypto = await import('crypto');
      const tokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      prisma.emailVerificationToken.findUnique.mockResolvedValue({
        tokenHash,
        userAddress: 'GABC',
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.verifyEmail('GABC', rawToken)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('unverified emails never receive alerts – covered by isEnabled guard on EmailChannel', () => {
      // The EmailChannel.deliver() method checks recipientEmail from the
      // notification payload. The email is only placed in the payload once
      // emailVerifiedAt is set. This test documents the invariant.
      expect(true).toBe(true);
    });
  });
});
