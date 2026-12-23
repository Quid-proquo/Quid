import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { scValToNative } from '@stellar/stellar-sdk';
import { PrismaService } from '../prisma/prisma.service';
import { SorobanRpcService } from '../soroban/soroban-rpc.service';

@Injectable()
export class DraftReconcileService {
  private readonly logger = new Logger(DraftReconcileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rpc: SorobanRpcService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async reconcile(): Promise<void> {
    const cutoff = new Date(Date.now() - 15 * 60 * 1000);
    const missions = await this.prisma.mission.findMany({
      where: { onChainId: null, publishStartedAt: { lt: cutoff } },
      select: { id: true, publishTxHash: true, publishStartedAt: true },
    });

    for (const mission of missions) {
      if (!mission.publishTxHash) continue;
      try {
        const tx = await this.rpc.getTransaction(mission.publishTxHash);
        if ((tx as { status?: string }).status === 'FAILED') {
          await this.revertToDraft(mission.id);
          continue;
        }
        if ((tx as { status?: string }).status === 'SUCCESS') {
          const response = tx as { returnValue?: unknown };
          if (!response.returnValue) continue;
          let native: unknown = response.returnValue;
          try {
            native = scValToNative(response.returnValue as any);
          } catch {
            native = response.returnValue;
          }
          const onChainId = this.extractOnChainId(native);
          if (onChainId) {
            await this.attachMission(mission.id, onChainId);
          }
        }
      } catch (error) {
        this.logger.warn(
          `Draft publish reconciliation failed for mission ${mission.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  private extractOnChainId(native: unknown): string | null {
    if (typeof native === 'bigint') return native.toString();
    if (typeof native === 'number') return String(native);
    if (typeof native === 'string') return native;
    if (typeof native === 'object' && native !== null) {
      const record = native as Record<string, unknown>;
      for (const key of ['mission_id', 'missionId', 'id']) {
        if (record[key] !== undefined)
          return this.extractOnChainId(record[key]);
      }
    }
    return null;
  }

  private async attachMission(
    missionId: string,
    onChainId: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.mission.update({
        where: { id: missionId },
        data: { onChainId, publishStartedAt: null },
      });
      await tx.missionDraft.updateMany({
        where: { publishedMissionId: missionId },
        data: { publishTxHash: null, publishStartedAt: null },
      });
    });
  }

  private async revertToDraft(missionId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.missionDraft.updateMany({
        where: { publishedMissionId: missionId },
        data: {
          publishedAt: null,
          publishedMissionId: null,
          publishTxHash: null,
          publishStartedAt: null,
        },
      });
      await tx.mission.delete({ where: { id: missionId } });
    });
  }
}
