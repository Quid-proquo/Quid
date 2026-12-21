import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { UploadQuotaExceededException } from './upload-quota-exceeded.exception';

export const DEFAULT_UPLOAD_DAILY_BYTES = 50 * 1024 * 1024;
export const DEFAULT_UPLOAD_DAILY_COUNT = 100;

@Injectable()
export class UploadQuotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async reserve(address: string, bytes: number): Promise<void> {
    const dailyBytes = this.limit(
      'UPLOAD_DAILY_BYTES',
      DEFAULT_UPLOAD_DAILY_BYTES,
    );
    const dailyCount = this.limit(
      'UPLOAD_DAILY_COUNT',
      DEFAULT_UPLOAD_DAILY_COUNT,
    );
    const now = new Date();
    const day = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() + 1,
        ) -
          now.getTime()) /
          1000,
      ),
    );

    if (bytes > dailyBytes) {
      throw new UploadQuotaExceededException(
        `Upload exceeds the daily ${dailyBytes} byte quota`,
        retryAfterSeconds,
      );
    }

    if (dailyCount < 1) {
      throw new UploadQuotaExceededException(
        'Daily upload count quota exceeded',
        retryAfterSeconds,
      );
    }

    await this.prisma.uploadUsage.upsert({
      where: { address_day: { address, day } },
      create: { address, day },
      update: {},
    });

    const reserved = await this.prisma.uploadUsage.updateMany({
      where: {
        address,
        day,
        bytesUsed: { lte: BigInt(dailyBytes - bytes) },
        uploadCount: { lt: dailyCount },
      },
      data: {
        bytesUsed: { increment: BigInt(bytes) },
        uploadCount: { increment: 1 },
      },
    });

    if (reserved.count === 1) {
      return;
    }

    const usage = await this.prisma.uploadUsage.findUnique({
      where: { address_day: { address, day } },
      select: { bytesUsed: true },
    });
    const byteQuotaExceeded =
      (usage?.bytesUsed ?? 0n) + BigInt(bytes) > BigInt(dailyBytes);

    throw new UploadQuotaExceededException(
      byteQuotaExceeded
        ? `Daily upload byte quota of ${dailyBytes} bytes exceeded`
        : 'Daily upload count quota exceeded',
      retryAfterSeconds,
    );
  }

  private limit(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw.trim() === '') {
      return fallback;
    }

    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
  }
}
