import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { DiscordChannel } from './discord.channel';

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

describe('DiscordChannel (BE-080)', () => {
  let channel: DiscordChannel;
  let config: { get: jest.Mock };
  let prisma: { notificationLink: { findUnique: jest.Mock } };

  beforeEach(() => {
    config = { get: jest.fn() };
    prisma = { notificationLink: { findUnique: jest.fn() } };
    channel = new DiscordChannel(
      config as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );
  });

  it('is disabled when DISCORD_BOT_TOKEN is missing', () => {
    config.get.mockReturnValue(undefined);
    expect(channel.isEnabled()).toBe(false);
  });

  it('is enabled when DISCORD_BOT_TOKEN is set', () => {
    config.get.mockImplementation((key: string) =>
      key === 'DISCORD_BOT_TOKEN' ? 'bot-token-discord' : undefined,
    );
    expect(channel.isEnabled()).toBe(true);
  });

  it('throws when deliver is called without a bot token', async () => {
    config.get.mockReturnValue(undefined);
    await expect(channel.deliver(makeEnvelope())).rejects.toThrow(
      'DISCORD_BOT_TOKEN is not configured',
    );
  });

  it('skips delivery silently when no Discord link exists for the user', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'DISCORD_BOT_TOKEN' ? 'bot-token-discord' : undefined,
    );
    prisma.notificationLink.findUnique.mockResolvedValue(null);

    await expect(channel.deliver(makeEnvelope())).resolves.toBeUndefined();
    expect(prisma.notificationLink.findUnique).toHaveBeenCalledWith({
      where: {
        userAddress_channel: {
          userAddress: RECIPIENT,
          channel: 'DISCORD',
        },
      },
      select: { externalId: true },
    });
  });

  it('opens a DM channel and sends a message when a link exists', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'DISCORD_BOT_TOKEN' ? 'bot-token-discord' : undefined,
    );
    prisma.notificationLink.findUnique.mockResolvedValue({
      externalId: 'discord-user-999',
    });

    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ id: 'dm-channel-1' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ id: 'msg-1' }),
      });
    global.fetch = mockFetch;

    await expect(channel.deliver(makeEnvelope())).resolves.toBeUndefined();

    // First call: create DM channel
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'https://discord.com/api/v10/users/@me/channels',
      expect.objectContaining({ method: 'POST' }),
    );
    // Second call: send message
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('dm-channel-1/messages'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('throws when creating a Discord DM channel fails', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'DISCORD_BOT_TOKEN' ? 'bot-token-discord' : undefined,
    );
    prisma.notificationLink.findUnique.mockResolvedValue({
      externalId: 'discord-user-999',
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: jest.fn().mockResolvedValue('Forbidden'),
    });

    await expect(channel.deliver(makeEnvelope())).rejects.toThrow(
      'Discord create DM channel error 403',
    );
  });
});
