import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const prisma = { user: { findUnique: jest.fn() } };
  let strategy: JwtStrategy;

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.ADMIN_ADDRESSES;
    strategy = new JwtStrategy(
      {
        getOrThrow: jest.fn().mockReturnValue('test-secret'),
      } as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );
  });

  it('rejects banned accounts on authenticated routes', async () => {
    prisma.user.findUnique.mockResolvedValue({ bannedAt: new Date() });

    await expect(
      strategy.validate({
        sub: 'user-1',
        address: 'GTARGET',
        iat: 1,
        exp: 2,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('allows an administrator to recover an accidentally banned admin account', async () => {
    process.env.ADMIN_ADDRESSES = 'GADMIN';
    prisma.user.findUnique.mockResolvedValue({ bannedAt: new Date() });

    await expect(
      strategy.validate({
        sub: 'admin-1',
        address: 'GADMIN',
        iat: 1,
        exp: 2,
      }),
    ).resolves.toEqual({ userId: 'admin-1', address: 'GADMIN' });
  });
});
