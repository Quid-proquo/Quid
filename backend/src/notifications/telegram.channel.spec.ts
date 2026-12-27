import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { TelegramChannel } from './telegram.channel';

const RECIPIENT = 'GHUNTER111';

function makeEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    notificationId: 'notif-1',
    recipientAddress: RECIPIENT,
    recipientEmail: null,
    type: 'SUBMISSION_PAID' as const,
    subject: 'Paid: Test mission',
    body: 'Your submission was accepted.',
    missionId: 'mission-1',
    submissionId: 'sub-1',
    rejectionReason: null,
    rewardAmount: '100',
    rewardToken: 'USDC',
    ...overrides,
  };
}

describe('TelegramChannel (BE-080)', () => {
  let channel: TelegramChannel;
  let config: { get: jest.Mock };
  let prisma: { notificationLink: { findUnique: jest.Mock } };

  beforeEach(() => {
    config = { get: jest.fn() };
    prisma = { notificationLink: { findUnique: jest.fn() } };
    channel = new TelegramChannel(
      config as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );
  });

  it('is disabled when TELEGRAM_BOT_TOKEN is missing', () => {
    config.get.mockReturnValue(undefined);
    expect(channel.isEnabled()).toBe(false);
  });

  it('is enabled when TELEGRAM_BOT_TOKEN is set', () => {
    config.get.mockImplementation((key: string) =>
      key === 'TELEGRAM_BOT_TOKEN' ? 'bot-token-123' : undefined,
    );
    expect(channel.isEnabled()).toBe(true);
  });

  it('throws when deliver is called without a bot token', async () => {
    config.get.mockReturnValue(undefined);
    await expect(channel.deliver(makeEnvelope())).rejects.toThrow(
      'TELEGRAM_BOT_TOKEN is not configured',
    );
  });

  it('skips delivery silently when no Telegram link exists for the user', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'TELEGRAM_BOT_TOKEN' ? 'bot-token-123' : undefined,
    );
    prisma.notificationLink.findUnique.mockResolvedValue(null);

    await expect(channel.deliver(makeEnvelope())).resolves.toBeUndefined();
    expect(prisma.notificationLink.findUnique).toHaveBeenCalledWith({
      where: {
        userAddress_channel: {
          userAddress: RECIPIENT,
          channel: 'TELEGRAM',
        },
      },
      select: { externalId: true },
    });
  });

  it('sends a message when a link exists and the API responds ok', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'TELEGRAM_BOT_TOKEN' ? 'bot-token-123' : undefined,
    );
    prisma.notificationLink.findUnique.mockResolvedValue({
      externalId: '12345678',
    });

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ ok: true }),
    });
    global.fetch = mockFetch;

    await expect(channel.deliver(makeEnvelope())).resolves.toBeUndefined();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('bot-token-123/sendMessage'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('throws when the Telegram API returns a non-2xx status', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'TELEGRAM_BOT_TOKEN' ? 'bot-token-123' : undefined,
    );
    prisma.notificationLink.findUnique.mockResolvedValue({
      externalId: '12345678',
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: jest.fn().mockResolvedValue('Bad Request'),
    });

    await expect(channel.deliver(makeEnvelope())).rejects.toThrow(
      'Telegram API error 400',
    );
  });
});
