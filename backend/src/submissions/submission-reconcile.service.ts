import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  Account,
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
} from '@stellar/stellar-sdk';
import { MissionStatus, SubmissionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SorobanRpcService } from '../soroban/soroban-rpc.service';
import { ChainSubmissionStatus, fromChainStatus } from './submission-status';

@Injectable()
export class SubmissionReconcileService {
  private readonly logger = new Logger(SubmissionReconcileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly rpc: SorobanRpcService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async reconcile(): Promise<void> {
    const maxReads = this.readLimit();
    const run = await this.prisma.reconcileRun.create({
      data: { missionsScanned: 0, reads: 0, repairs: 0, errors: 0 },
    });
    let reads = 0;
    let repairs = 0;
    let errors = 0;
    let missionsScanned = 0;

    try {
      const missions = await this.prisma.mission.findMany({
        where: {
          status: {
            in: [
              MissionStatus.OPEN,
              MissionStatus.STARTED,
              MissionStatus.PAUSED,
            ],
          },
          onChainId: { not: null },
        },
        include: {
          submissions: {
            select: { id: true, hunterAddress: true, status: true },
          },
        },
      });
      missionsScanned = missions.length;

      for (const mission of missions) {
        for (const submission of mission.submissions) {
          if (reads >= maxReads) break;
          reads += 1;
          try {
            const chainStatus = await this.readSubmission(
              mission.onChainId!,
              submission.hunterAddress,
            );
            if (chainStatus !== submission.status) {
              await this.prisma.submission.update({
                where: { id: submission.id },
                data: { status: chainStatus, chainConfirmed: true },
              });
              repairs += 1;
              this.logger.log(
                `Repaired submission ${submission.id}: ${submission.status} -> ${chainStatus}`,
              );
            }
          } catch (error) {
            errors += 1;
            this.logger.warn(
              `Reconcile read failed for submission ${submission.id}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
        if (reads >= maxReads) break;
      }
    } finally {
      await this.prisma.reconcileRun.update({
        where: { id: run.id },
        data: {
          finishedAt: new Date(),
          missionsScanned,
          reads,
          repairs,
          errors,
        },
      });
    }
  }

  async readSubmission(
    missionId: string,
    hunterAddress: string,
  ): Promise<SubmissionStatus> {
    const contractId = this.config.get<string>('CONTRACT_ID');
    if (!contractId) throw new Error('CONTRACT_ID is not configured');
    const networkPassphrase = this.config.get<string>(
      'STELLAR_NETWORK',
      Networks.TESTNET,
    );
    const account = new Account(
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      '0',
    );
    const contract = new Contract(contractId);
    const operation = contract.call(
      'get_submission',
      nativeToScVal(BigInt(missionId), { type: 'u64' }),
      Address.fromString(hunterAddress).toScVal(),
    );
    const tx = new TransactionBuilder(account, {
      fee: '100',
      networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(30)
      .build();
    const result = await this.rpc.simulateTransaction(tx);
    if (!('result' in result) || !result.result?.retval)
      throw new Error('Submission is missing from chain or simulation failed');
    const native = scValToNative(result.result.retval) as {
      status?: unknown;
    };
    const status =
      typeof native === 'object' && native !== null ? native.status : undefined;
    return fromChainStatus(status as ChainSubmissionStatus | number);
  }

  private readLimit(): number {
    const configured = Number(
      this.config.get<string>('RECONCILE_MAX_READS') ?? '500',
    );
    return Number.isFinite(configured) && configured > 0
      ? Math.floor(configured)
      : 500;
  }
}
