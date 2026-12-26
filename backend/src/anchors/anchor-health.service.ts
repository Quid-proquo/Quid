import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CashoutStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AnchorHealthService {
  private readonly logger = new Logger(AnchorHealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 */15 * * * *')
  async checkAll(): Promise<void> {
    const anchors = await (this.prisma as any).anchor.findMany({
      where: { enabled: true },
    });
    for (const anchor of anchors) await this.checkAnchor(anchor.domain);
  }

  async checkAnchor(domain: string): Promise<boolean> {
    let healthy = false;
    try {
      const tomlResponse = await fetch(
        `https://${domain}/.well-known/stellar.toml`,
        { signal: this.abortSignal() },
      );
      if (!tomlResponse.ok) throw new Error(`toml ${tomlResponse.status}`);
      const toml = await tomlResponse.text();
      const transfer =
        this.tomlValue(toml, 'TRANSFER_SERVER_SEP0024') ??
        this.tomlValue(toml, 'TRANSFER_SERVER_SEP24');
      const webAuth = this.tomlValue(toml, 'WEB_AUTH_ENDPOINT');
      if (!transfer || !webAuth)
        throw new Error('required anchor endpoints missing');

      const infoResponse = await fetch(`${transfer.replace(/\/$/, '')}/info`, {
        signal: this.abortSignal(),
      });
      if (!infoResponse.ok) throw new Error(`info ${infoResponse.status}`);
      const challengeResponse = await fetch(
        `${webAuth.replace(/\/$/, '')}/challenge?account=GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF`,
        { signal: this.abortSignal() },
      );
      if (!challengeResponse.ok)
        throw new Error(`challenge ${challengeResponse.status}`);
      healthy = true;
    } catch (error) {
      this.logger.warn(
        `Anchor ${domain} health check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const anchor = await (this.prisma as any).anchor.findUnique({
      where: { domain },
    });
    const failureCount = healthy ? 0 : (anchor?.failureCount ?? 0) + 1;
    await (this.prisma as any).anchor.update({
      where: { domain },
      data: {
        failureCount,
        healthy: healthy
          ? true
          : failureCount < 3
            ? (anchor?.healthy ?? false)
            : false,
        lastCheckedAt: new Date(),
      },
    });
    return healthy;
  }

  async successRate(
    domain: string,
  ): Promise<{ started: number; completed: number; rate: number }> {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [started, completed] = await Promise.all([
      this.prisma.cashout.count({
        where: { anchorDomain: domain, createdAt: { gte: since } },
      }),
      this.prisma.cashout.count({
        where: {
          anchorDomain: domain,
          status: CashoutStatus.COMPLETED,
          createdAt: { gte: since },
        },
      }),
    ]);
    return {
      started,
      completed,
      rate: started === 0 ? 0 : completed / started,
    };
  }

  private tomlValue(text: string, key: string): string | undefined {
    const match = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.toUpperCase().startsWith(`${key}=`));
    if (!match) return undefined;
    const value = match.split('=').slice(1).join('=').trim();
    return value.startsWith('"') && value.endsWith('"')
      ? value.slice(1, -1)
      : value;
  }

  private abortSignal(): AbortSignal {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 5000);
    return controller.signal;
  }
}
