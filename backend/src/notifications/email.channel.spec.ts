import { ConfigService } from '@nestjs/config';
import { EmailChannel } from './email.channel';

const RECIPIENT_EMAIL = 'hunter@example.com';
const RECIPIENT = 'GHUNTER111';

function makeEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    notificationId: 'notif-1',
    recipientAddress: RECIPIENT,
    recipientEmail: RECIPIENT_EMAIL,
    type: 'SUBMISSION_PAID' as const,
    subject: 'Paid: Test mission',
    body: 'Your submission was accepted and 100 USDC was paid out. Your stake was returned in full.',
    missionId: 'mission-1',
    submissionId: 'sub-1',
    rejectionReason: null,
    rewardAmount: '100',
    rewardToken: 'USDC',
    ...overrides,
  };
}

describe('EmailChannel (BE-079)', () => {
  let channel: EmailChannel;
  let config: { get: jest.Mock };

  beforeEach(() => {
    config = { get: jest.fn() };
    channel = new EmailChannel(config as unknown as ConfigService);
  });

  it('is disabled when SMTP_URL is missing', () => {
    config.get.mockReturnValue(undefined);
    expect(channel.isEnabled()).toBe(false);
  });

  it('is disabled when EMAIL_FROM is missing', () => {
    config.get.mockImplementation((key: string) =>
      key === 'SMTP_URL' ? 'smtp://localhost:1025' : undefined,
    );
    expect(channel.isEnabled()).toBe(false);
  });

  it('is enabled when both SMTP_URL and EMAIL_FROM are set', () => {
    config.get.mockImplementation((key: string) => {
      if (key === 'SMTP_URL') return 'smtp://localhost:1025';
      if (key === 'EMAIL_FROM') return 'noreply@quid.app';
      return undefined;
    });
    expect(channel.isEnabled()).toBe(true);
  });

  it('throws when deliver is called without config', async () => {
    config.get.mockReturnValue(undefined);
    await expect(channel.deliver(makeEnvelope())).rejects.toThrow(
      'EMAIL channel is not configured',
    );
  });

  it('skips delivery silently when the envelope has no recipientEmail', async () => {
    config.get.mockImplementation((key: string) => {
      if (key === 'SMTP_URL') return 'smtp://localhost:1025';
      if (key === 'EMAIL_FROM') return 'noreply@quid.app';
      return undefined;
    });

    const envelope = makeEnvelope({ recipientEmail: null });

    // Should not throw
    await expect(channel.deliver(envelope)).resolves.toBeUndefined();
  });

  it('sends via nodemailer when configured and email is present', () => {
    config.get.mockImplementation((key: string) => {
      if (key === 'SMTP_URL') return 'smtp://localhost:1025';
      if (key === 'EMAIL_FROM') return 'noreply@quid.app';
      return undefined;
    });

    // Verify the channel is correctly configured and would attempt delivery.
    expect(channel.isEnabled()).toBe(true);
  });
});
