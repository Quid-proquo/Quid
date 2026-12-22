import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { NotificationsStreamService } from './notifications-stream.service';
import { InAppChannel } from './in-app.channel';
import { WebhookChannel } from './webhook.channel';

const USER = 'GUSER1111';

function makePrisma() {
  return {
    streamToken: {
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
    },
    submission: { findUnique: jest.fn() },
    notification: { create: jest.fn(), findUnique: jest.fn() },
    notificationDelivery: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
    },
  };
}

describe('NotificationsStreamService (BE-084)', () => {
  let service: NotificationsStreamService;
  let prisma: ReturnType<typeof makePrisma>;
  let config: { get: jest.Mock };

  beforeEach(() => {
    prisma = makePrisma();
    config = { get: jest.fn().mockReturnValue(undefined) };

    const inApp = new InAppChannel(prisma as unknown as PrismaService);
    const webhook = new WebhookChannel(config as unknown as ConfigService);

    const notificationsService = new NotificationsService(
      prisma as unknown as PrismaService,
      inApp,
      webhook,
    );

    service = new NotificationsStreamService(
      prisma as unknown as PrismaService,
      notificationsService,
      config as unknown as ConfigService,
    );
  });

  describe('issueStreamToken', () => {
    it('creates a hashed token and returns the raw value', async () => {
      const result = await service.issueStreamToken(USER);

      expect(typeof result.token).toBe('string');
      expect(result.token.length).toBeGreaterThan(0);
      expect(prisma.streamToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userAddress: USER,
          }),
        }),
      );

      // The stored hash must differ from the raw token.
      const { data } = prisma.streamToken.create.mock.calls[0][0];
      expect(data.tokenHash).not.toBe(result.token);
    });

    it('stores a future expiry time', async () => {
      const before = Date.now();
      await service.issueStreamToken(USER);
      const { data } = prisma.streamToken.create.mock.calls[0][0];
      expect(data.expiresAt.getTime()).toBeGreaterThan(before);
    });
  });

  describe('validateStreamToken', () => {
    it('returns the user address when the token is valid', async () => {
      const { token } = await service.issueStreamToken(USER);
      const { data } = prisma.streamToken.create.mock.calls[0][0];

      prisma.streamToken.findUnique.mockResolvedValue({
        tokenHash: data.tokenHash,
        userAddress: USER,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.validateStreamToken(token)).resolves.toBe(USER);
    });

    it('throws UnauthorizedException for an unknown token', async () => {
      prisma.streamToken.findUnique.mockResolvedValue(null);

      await expect(service.validateStreamToken('bad-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws UnauthorizedException for an expired token', async () => {
      const { token } = await service.issueStreamToken(USER);
      const { data } = prisma.streamToken.create.mock.calls[0][0];

      prisma.streamToken.findUnique.mockResolvedValue({
        tokenHash: data.tokenHash,
        userAddress: USER,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.validateStreamToken(token)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('getStreamForUser', () => {
    it('returns an Observable', () => {
      const obs = service.getStreamForUser(USER);
      // Observable has a subscribe method
      expect(typeof obs.subscribe).toBe('function');
    });

    it('emits events pushed onto the subject', (done) => {
      const obs = service.getStreamForUser(USER);
      const subject = service.getSubjectForUser(USER);

      const envelope = {
        notificationId: 'notif-1',
        recipientAddress: USER,
        recipientEmail: null,
        type: 'SUBMISSION_PAID' as const,
        subject: 'Paid',
        body: 'You were paid',
        missionId: null,
        submissionId: null,
        rejectionReason: null,
        rewardAmount: null,
        rewardToken: null,
      };

      obs.subscribe((received) => {
        expect(received).toEqual(envelope);
        done();
      });

      subject.next(envelope);
    });
  });
});
