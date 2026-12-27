import { DraftReconcileService } from './draft-reconcile.service';

describe('DraftReconcileService', () => {
  let prisma: any;
  let rpc: any;
  let service: DraftReconcileService;

  beforeEach(() => {
    prisma = {
      mission: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        delete: jest.fn(),
      },
      missionDraft: { updateMany: jest.fn() },
      $transaction: jest.fn((fn: (tx: unknown) => unknown) =>
        Promise.resolve(fn(prisma)),
      ),
    };
    rpc = { getTransaction: jest.fn() };
    service = new DraftReconcileService(prisma, rpc);
  });

  it('attaches the on-chain id from a successful tx return value', async () => {
    prisma.mission.findMany.mockResolvedValue([
      {
        id: 'mission-1',
        publishTxHash: 'a'.repeat(64),
        publishStartedAt: new Date(0),
      },
    ]);
    rpc.getTransaction.mockResolvedValue({
      status: 'SUCCESS',
      returnValue: { mission_id: 123n },
    });
    await service.reconcile();
    expect(prisma.mission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ onChainId: '123' }),
      }),
    );
  });

  it('reverts an orphan mission to draft when the tx failed', async () => {
    prisma.mission.findMany.mockResolvedValue([
      {
        id: 'mission-1',
        publishTxHash: 'b'.repeat(64),
        publishStartedAt: new Date(0),
      },
    ]);
    rpc.getTransaction.mockResolvedValue({ status: 'FAILED' });
    await service.reconcile();
    expect(prisma.missionDraft.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          publishedAt: null,
          publishedMissionId: null,
        }),
      }),
    );
    expect(prisma.mission.delete).toHaveBeenCalledWith({
      where: { id: 'mission-1' },
    });
  });

  it('waits for transactions with no publish hash', async () => {
    prisma.mission.findMany.mockResolvedValue([
      { id: 'mission-1', publishTxHash: null, publishStartedAt: new Date(0) },
    ]);
    await service.reconcile();
    expect(rpc.getTransaction).not.toHaveBeenCalled();
  });

  it('handles RPC lookup errors without mutating the draft', async () => {
    prisma.mission.findMany.mockResolvedValue([
      {
        id: 'mission-1',
        publishTxHash: 'c'.repeat(64),
        publishStartedAt: new Date(0),
      },
    ]);
    rpc.getTransaction.mockRejectedValue(new Error('RPC unavailable'));
    await expect(service.reconcile()).resolves.toBeUndefined();
    expect(prisma.mission.update).not.toHaveBeenCalled();
  });
});
