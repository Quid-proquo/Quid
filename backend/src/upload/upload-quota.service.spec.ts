import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { UploadQuotaExceededException } from './upload-quota-exceeded.exception';
import { UploadQuotaService } from './upload-quota.service';

interface Usage {
  bytesUsed: bigint;
  uploadCount: number;
}

describe('UploadQuotaService', () => {
  const rows = new Map<string, Usage>();
  const settings: Record<string, string> = {
    UPLOAD_DAILY_BYTES: '10',
    UPLOAD_DAILY_COUNT: '2',
  };
  const rowKey = (address: string, day: Date) =>
    `${address}:${day.toISOString()}`;

  const uploadUsage = {
    upsert: jest.fn(
      async (args: {
        where: { address_day: { address: string; day: Date } };
      }) => {
        const { address, day } = args.where.address_day;
        const key = rowKey(address, day);
        if (!rows.has(key)) {
          rows.set(key, { bytesUsed: 0n, uploadCount: 0 });
        }
      },
    ),
    updateMany: jest.fn(
      async (args: {
        where: {
          address: string;
          day: Date;
          bytesUsed: { lte: bigint };
          uploadCount: { lt: number };
        };
        data: {
          bytesUsed: { increment: bigint };
          uploadCount: { increment: number };
        };
      }) => {
        const row = rows.get(rowKey(args.where.address, args.where.day));
        if (
          !row ||
          row.bytesUsed > args.where.bytesUsed.lte ||
          row.uploadCount >= args.where.uploadCount.lt
        ) {
          return { count: 0 };
        }

        row.bytesUsed += args.data.bytesUsed.increment;
        row.uploadCount += args.data.uploadCount.increment;
        return { count: 1 };
      },
    ),
    findUnique: jest.fn(
      async (args: {
        where: { address_day: { address: string; day: Date } };
      }) => {
        const { address, day } = args.where.address_day;
        return rows.get(rowKey(address, day)) ?? null;
      },
    ),
  };
  const prismaMock = { uploadUsage };
  const configMock = {
    get: (key: string) => settings[key],
  };

  let service: UploadQuotaService;

  beforeEach(async () => {
    rows.clear();
    settings.UPLOAD_DAILY_COUNT = '2';
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadQuotaService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    service = module.get<UploadQuotaService>(UploadQuotaService);
  });

  it('reserves bytes and count for the authenticated wallet', async () => {
    await service.reserve('GWALLET', 6);
    await service.reserve('GWALLET', 4);

    const reservation = uploadUsage.updateMany.mock.calls[0][0];
    expect(reservation.where.address).toBe('GWALLET');
    expect(reservation.where.bytesUsed.lte).toBe(4n);
    expect(rows.get(rowKey('GWALLET', reservation.where.day))).toEqual({
      bytesUsed: 10n,
      uploadCount: 2,
    });
  });

  it('rejects a reservation exceeding the daily byte limit without incrementing usage', async () => {
    await service.reserve('GWALLET', 6);

    await expect(service.reserve('GWALLET', 5)).rejects.toMatchObject({
      status: 429,
      response: expect.objectContaining({
        code: 'UPLOAD_QUOTA_EXCEEDED',
        message: expect.stringContaining('byte quota'),
      }),
    });

    const reservation = uploadUsage.updateMany.mock.calls[0][0];
    expect(rows.get(rowKey('GWALLET', reservation.where.day))).toEqual({
      bytesUsed: 6n,
      uploadCount: 1,
    });
  });

  it('rejects a reservation exceeding the daily upload count limit', async () => {
    settings.UPLOAD_DAILY_COUNT = '1';
    await service.reserve('GWALLET', 3);

    await expect(service.reserve('GWALLET', 3)).rejects.toBeInstanceOf(
      UploadQuotaExceededException,
    );

    const reservation = uploadUsage.updateMany.mock.calls[0][0];
    expect(rows.get(rowKey('GWALLET', reservation.where.day))).toEqual({
      bytesUsed: 3n,
      uploadCount: 1,
    });
  });

  it('atomically allows only one concurrent reservation that would exceed the byte cap', async () => {
    const outcomes = await Promise.allSettled([
      service.reserve('GWALLET', 6),
      service.reserve('GWALLET', 6),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(
      1,
    );
    const reservation = uploadUsage.updateMany.mock.calls[0][0];
    expect(rows.get(rowKey('GWALLET', reservation.where.day))).toEqual({
      bytesUsed: 6n,
      uploadCount: 1,
    });
  });
});
