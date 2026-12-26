import { MissionStatus, SubmissionStatus } from '@prisma/client';
import { SubmissionReconcileService } from './submission-reconcile.service';

describe('SubmissionReconcileService', () => {
  let prisma: any;
  let service: SubmissionReconcileService;
  let config: any;

  beforeEach(() => {
    prisma = {
      reconcileRun: {
        create: jest.fn().mockResolvedValue({ id: 'run-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      mission: { findMany: jest.fn().mockResolvedValue([]) },
      submission: { update: jest.fn().mockResolvedValue({}) },
    };
    config = {
      get: jest.fn((key: string, fallback?: string) =>
        key === 'RECONCILE_MAX_READS'
          ? '500'
          : key === 'CONTRACT_ID'
            ? 'C-contract'
            : fallback,
      ),
    };
    service = new SubmissionReconcileService(prisma, config, {
      simulateTransaction: jest.fn(),
    } as any);
  });

  it('repairs PENDING to PAID and logs the before and after', async () => {
    prisma.mission.findMany.mockResolvedValue([
      {
        id: 'mission-db',
        onChainId: '42',
        status: MissionStatus.OPEN,
        submissions: [
          {
            id: 'sub-1',
            hunterAddress: 'GHUNTER',
            status: SubmissionStatus.PENDING,
          },
        ],
      },
    ]);
    jest
      .spyOn(service, 'readSubmission')
      .mockResolvedValue(SubmissionStatus.PAID);
    await service.reconcile();
    expect(prisma.submission.update).toHaveBeenCalledWith({
      where: { id: 'sub-1' },
      data: { status: SubmissionStatus.PAID, chainConfirmed: true },
    });
    expect(prisma.reconcileRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ reads: 1, repairs: 1, errors: 0 }),
      }),
    );
  });

  it('is a no-op when DB and chain agree', async () => {
    prisma.mission.findMany.mockResolvedValue([
      {
        onChainId: '42',
        submissions: [
          {
            id: 'sub-1',
            hunterAddress: 'GHUNTER',
            status: SubmissionStatus.APPROVED,
          },
        ],
      },
    ]);
    jest
      .spyOn(service, 'readSubmission')
      .mockResolvedValue(SubmissionStatus.APPROVED);
    await service.reconcile();
    expect(prisma.submission.update).not.toHaveBeenCalled();
  });

  it('counts read errors and continues', async () => {
    prisma.mission.findMany.mockResolvedValue([
      {
        onChainId: '42',
        submissions: [
          {
            id: 'sub-1',
            hunterAddress: 'GHUNTER',
            status: SubmissionStatus.PENDING,
          },
        ],
      },
    ]);
    jest
      .spyOn(service, 'readSubmission')
      .mockRejectedValue(new Error('RPC unavailable'));
    await service.reconcile();
    expect(prisma.reconcileRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ reads: 1, repairs: 0, errors: 1 }),
      }),
    );
  });

  it('rate limits reads to RECONCILE_MAX_READS', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'RECONCILE_MAX_READS' ? '1' : undefined,
    );
    prisma.mission.findMany.mockResolvedValue([
      {
        onChainId: '42',
        submissions: [
          {
            id: 'sub-1',
            hunterAddress: 'G1',
            status: SubmissionStatus.PENDING,
          },
          {
            id: 'sub-2',
            hunterAddress: 'G2',
            status: SubmissionStatus.PENDING,
          },
        ],
      },
    ]);
    const read = jest
      .spyOn(service, 'readSubmission')
      .mockResolvedValue(SubmissionStatus.PENDING);
    await service.reconcile();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('handles database query failure and still closes the run', async () => {
    prisma.mission.findMany.mockRejectedValue(
      new Error('database unavailable'),
    );
    await expect(service.reconcile()).rejects.toThrow('database unavailable');
    expect(prisma.reconcileRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishedAt: expect.any(Date) }),
      }),
    );
  });
});
