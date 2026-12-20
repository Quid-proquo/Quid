import { WebhooksService } from './webhooks.service';

describe('WebhooksService', () => {
  const prisma: any = {
    webhookSubscription: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  let service: WebhooksService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new WebhooksService(prisma, audit as never);
  });

  it('rejects private IP URLs', async () => {
    await expect(
      service.assertSafeUrl('https://127.0.0.1/hook'),
    ).rejects.toThrow();
    await expect(
      service.assertSafeUrl('https://10.0.0.1/hook'),
    ).rejects.toThrow();
  });

  it('shows secret once and stores hash', async () => {
    prisma.webhookSubscription.count.mockResolvedValue(0);
    (service as any).assertSafeUrl = jest.fn().mockResolvedValue(undefined);
    prisma.webhookSubscription.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: '1', ...data }),
    );
    const res = await service.create('GOWNER', {
      url: 'https://example.com/hook',
      events: ['report.new'],
    });
    expect(res.secret).toBeDefined();
    expect(res.secretHash).not.toBe(res.secret);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: 'GOWNER',
        action: 'webhook.create',
        targetType: 'webhook',
      }),
    );
  });

  it('audits webhook updates with before and after state', async () => {
    const before = { id: 'hook-1', ownerAddress: 'GOWNER', active: true };
    const after = { ...before, active: false };
    prisma.webhookSubscription.findFirst.mockResolvedValue(before);
    prisma.webhookSubscription.update.mockResolvedValue(after);

    await service.update('GOWNER', 'hook-1', { active: false });

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'webhook.update',
        before,
        after,
      }),
    );
  });

  it('audits webhook deletion with the removed state', async () => {
    const before = { id: 'hook-1', ownerAddress: 'GOWNER' };
    prisma.webhookSubscription.findFirst.mockResolvedValue(before);
    prisma.webhookSubscription.delete.mockResolvedValue(before);

    await service.remove('GOWNER', 'hook-1');

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'webhook.delete', before }),
    );
  });

  it('audits webhook secret rotation without passing the returned secret', async () => {
    const before = { id: 'hook-1', ownerAddress: 'GOWNER', secretHash: 'old' };
    const after = { ...before, secretHash: 'new' };
    prisma.webhookSubscription.findFirst.mockResolvedValue(before);
    prisma.webhookSubscription.update.mockResolvedValue(after);

    const result = await service.rotateSecret('GOWNER', 'hook-1');

    expect(result.secret).toBeDefined();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'webhook.rotate_secret',
        before,
        after,
      }),
    );
    expect(JSON.stringify(audit.record.mock.calls[0][0])).not.toContain(
      result.secret,
    );
  });
});
