import { AnchorHealthService } from './anchor-health.service';

describe('AnchorHealthService', () => {
  let prisma: any;
  let service: AnchorHealthService;

  beforeEach(() => {
    prisma = {
      anchor: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      cashout: { count: jest.fn() },
    };
    service = new AnchorHealthService(prisma);
  });

  it('marks healthy after a successful toml, info, and challenge check', async () => {
    prisma.anchor.findUnique.mockResolvedValue({
      failureCount: 0,
      healthy: false,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(
            'TRANSFER_SERVER_SEP0024="https://a/sep24"\nWEB_AUTH_ENDPOINT="https://a/auth"',
          ),
      } as any)
      .mockResolvedValueOnce({ ok: true } as any)
      .mockResolvedValueOnce({ ok: true } as any);
    await expect(service.checkAnchor('a')).resolves.toBe(true);
    expect(prisma.anchor.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ healthy: true, failureCount: 0 }),
      }),
    );
  });

  it('keeps healthy for one or two failures', async () => {
    prisma.anchor.findUnique.mockResolvedValue({
      failureCount: 1,
      healthy: true,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 503 } as any);
    await service.checkAnchor('a');
    expect(prisma.anchor.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ healthy: true, failureCount: 2 }),
      }),
    );
  });

  it('marks unhealthy on the third consecutive failure', async () => {
    prisma.anchor.findUnique.mockResolvedValue({
      failureCount: 2,
      healthy: true,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 503 } as any);
    await service.checkAnchor('a');
    expect(prisma.anchor.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ healthy: false, failureCount: 3 }),
      }),
    );
  });

  it('resets the failure counter after success', async () => {
    prisma.anchor.findUnique.mockResolvedValue({
      failureCount: 2,
      healthy: false,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(
            'TRANSFER_SERVER_SEP0024="https://a/sep24"\nWEB_AUTH_ENDPOINT="https://a/auth"',
          ),
      } as any)
      .mockResolvedValueOnce({ ok: true } as any)
      .mockResolvedValueOnce({ ok: true } as any);
    await service.checkAnchor('a');
    expect(prisma.anchor.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failureCount: 0, healthy: true }),
      }),
    );
  });

  it('returns the 7-day completed/started success rate', async () => {
    prisma.cashout.count.mockResolvedValueOnce(10).mockResolvedValueOnce(8);
    await expect(service.successRate('a')).resolves.toEqual({
      started: 10,
      completed: 8,
      rate: 0.8,
    });
  });
});
