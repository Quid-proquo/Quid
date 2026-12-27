/**
 * BE-083: specs for the new mission-lifecycle notification types.
 * Tests idempotency, happy paths, and error resilience.
 */
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { InAppChannel } from './in-app.channel';
import { NotificationsService } from './notifications.service';
import { WebhookChannel } from './webhook.channel';

const MISSION_ID = 'mission-1';
const HUNTER = 'GHUNTER111';
const CREATOR = 'GCREATOR111';
const MISSION_TITLE = 'Test the dApp';
const IDEM_KEY = 'idem-key-abc';

describe('NotificationsService lifecycle alerts (BE-083)', () => {
  let service: NotificationsService;
  let prisma: {
    submission: { findUnique: jest.Mock };
    notification: {
      create: jest.Mock;
      findUnique: jest.Mock;
    };
    notificationDelivery: {
      createMany: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let config: { get: jest.Mock };

  beforeEach(() => {
    prisma = {
      submission: { findUnique: jest.fn() },
      notification: {
        create: jest.fn().mockResolvedValue({ id: 'notification-1' }),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      notificationDelivery: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    config = { get: jest.fn().mockReturnValue(undefined) };

    const inApp = new InAppChannel(prisma as unknown as PrismaService);
    const webhook = new WebhookChannel(config as unknown as ConfigService);

    service = new NotificationsService(
      prisma as unknown as PrismaService,
      inApp,
      webhook,
    );
  });

  describe('notifySubmissionReceived', () => {
    it('queues a SUBMISSION_RECEIVED alert for the creator', async () => {
      const id = await service.notifySubmissionReceived(
        MISSION_ID,
        HUNTER,
        CREATOR,
        MISSION_TITLE,
      );

      expect(id).toBe('notification-1');
      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientAddress: CREATOR,
            type: 'SUBMISSION_RECEIVED',
            subject: `New report: ${MISSION_TITLE}`,
          }),
        }),
      );
    });

    it('skips duplicate when idempotency key already exists', async () => {
      prisma.notification.findUnique.mockResolvedValue({
        id: 'notification-1',
      });

      const id = await service.notifySubmissionReceived(
        MISSION_ID,
        HUNTER,
        CREATOR,
        MISSION_TITLE,
        IDEM_KEY,
      );

      expect(id).toBe('notification-1');
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('swallows errors so the caller is not crashed', async () => {
      prisma.notification.create.mockRejectedValue(new Error('db down'));

      await expect(
        service.notifySubmissionReceived(
          MISSION_ID,
          HUNTER,
          CREATOR,
          MISSION_TITLE,
        ),
      ).resolves.toBeNull();
    });
  });

  describe('notifyProofVerified', () => {
    it('queues a PROOF_VERIFIED alert for the hunter', async () => {
      const id = await service.notifyProofVerified(
        MISSION_ID,
        HUNTER,
        MISSION_TITLE,
      );

      expect(id).toBe('notification-1');
      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientAddress: HUNTER,
            type: 'PROOF_VERIFIED',
            subject: `Proof verified: ${MISSION_TITLE}`,
          }),
        }),
      );
    });
  });

  describe('notifyProofRejected', () => {
    it('includes the verdict in the body', async () => {
      await service.notifyProofRejected(
        MISSION_ID,
        HUNTER,
        MISSION_TITLE,
        'Insufficient evidence',
      );

      const { data } = prisma.notification.create.mock.calls[0][0];
      expect(data.body).toContain('Insufficient evidence');
      expect(data.type).toBe('PROOF_REJECTED');
    });

    it('omits the reason sentence when no verdict is given', async () => {
      await service.notifyProofRejected(
        MISSION_ID,
        HUNTER,
        MISSION_TITLE,
        null,
      );

      const { data } = prisma.notification.create.mock.calls[0][0];
      expect(data.body).not.toContain('Reason:');
    });
  });

  describe('notifyDisputeOpened', () => {
    it('queues a DISPUTE_OPENED alert', async () => {
      await service.notifyDisputeOpened(
        MISSION_ID,
        'sub-1',
        CREATOR,
        MISSION_TITLE,
      );

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ type: 'DISPUTE_OPENED' }),
        }),
      );
    });
  });

  describe('notifyDisputeResolved', () => {
    it('includes the resolution in the body', async () => {
      await service.notifyDisputeResolved(
        MISSION_ID,
        'sub-1',
        CREATOR,
        MISSION_TITLE,
        'Hunter wins',
      );

      const { data } = prisma.notification.create.mock.calls[0][0];
      expect(data.body).toContain('Hunter wins');
      expect(data.type).toBe('DISPUTE_RESOLVED');
    });
  });

  describe('notifyMissionExpiring', () => {
    it('queues a MISSION_EXPIRING alert', async () => {
      const expires = new Date('2026-12-31T23:59:00Z');

      await service.notifyMissionExpiring(
        MISSION_ID,
        HUNTER,
        MISSION_TITLE,
        expires,
      );

      const { data } = prisma.notification.create.mock.calls[0][0];
      expect(data.type).toBe('MISSION_EXPIRING');
      expect(data.body).toContain('2026-12-31');
    });
  });

  describe('notifyTipReceived', () => {
    it('queues a TIP_RECEIVED alert', async () => {
      await service.notifyTipReceived(HUNTER, MISSION_TITLE, '5', 'XLM');

      const { data } = prisma.notification.create.mock.calls[0][0];
      expect(data.type).toBe('TIP_RECEIVED');
      expect(data.body).toContain('5 XLM');
    });
  });

  describe('notifyBadgeEarned', () => {
    it('queues a BADGE_EARNED alert', async () => {
      await service.notifyBadgeEarned(HUNTER, 'Pioneer');

      const { data } = prisma.notification.create.mock.calls[0][0];
      expect(data.type).toBe('BADGE_EARNED');
      expect(data.subject).toContain('Pioneer');
    });
  });

  describe('idempotency (BE-083)', () => {
    it('replaying an event does not create a second notification', async () => {
      prisma.notification.findUnique.mockResolvedValue({
        id: 'notification-1',
      });

      const first = await service.notifySubmissionReceived(
        MISSION_ID,
        HUNTER,
        CREATOR,
        MISSION_TITLE,
        IDEM_KEY,
      );
      const second = await service.notifySubmissionReceived(
        MISSION_ID,
        HUNTER,
        CREATOR,
        MISSION_TITLE,
        IDEM_KEY,
      );

      expect(first).toBe('notification-1');
      expect(second).toBe('notification-1');
      // create is never called because findUnique found the existing record
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });
  });
});
