import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { rpc } from '@stellar/stellar-sdk';
import {
  loadNetworkConfigs,
  NetworkConfig,
  NetworkId,
  requireNetwork,
} from '../config/networks';
import {
  RpcNotFoundError,
  RpcRateLimitedError,
  RpcUnavailableError,
} from './soroban-rpc.errors';

type RpcServer = rpc.Server;

const DEFAULT_MAX_CONCURRENCY = 8;
const MAX_RETRIES = 4;

/**
 * Per-network Soroban RPC clients (BE-103).
 * Prefer `forNetwork(id)` so mainnet proofs never hit the testnet RPC.
 */
@Injectable()
export class SorobanRpcService {
  private readonly clients = new Map<
    string,
    {
      server: RpcServer;
      config: NetworkConfig;
      active: number;
      queue: Array<() => void>;
    }
  >();
  private readonly networks: Map<NetworkId, NetworkConfig>;
  private readonly maxConcurrency: number;
  /** Default network when callers omit an id (legacy behavior = testnet). */
  private readonly defaultNetwork: NetworkId;

  constructor(private readonly config: ConfigService) {
    const configured = Number(
      this.config.get<string>('RPC_MAX_CONCURRENCY') ?? DEFAULT_MAX_CONCURRENCY,
    );
    this.maxConcurrency =
      Number.isFinite(configured) && configured > 0
        ? Math.floor(configured)
        : DEFAULT_MAX_CONCURRENCY;
    this.networks = loadNetworkConfigs(process.env);
    this.defaultNetwork = this.networks.has('testnet')
      ? 'testnet'
      : [...this.networks.keys()][0];

    for (const [id, cfg] of this.networks) {
      this.clients.set(id, {
        server: new rpc.Server(cfg.rpcUrl, {
          allowHttp: cfg.rpcUrl.startsWith('http://'),
        }),
        config: cfg,
        active: 0,
        queue: [],
      });
    }
  }

  /** Return the RPC handle bound to a configured network. */
  forNetwork(network: string): {
    network: NetworkConfig;
    getTransaction: (hash: string) => Promise<unknown>;
    getLedgerEntries: (
      ...args: Parameters<RpcServer['getLedgerEntries']>
    ) => Promise<unknown>;
  } {
    const cfg = requireNetwork(this.networks, network);
    const client = this.clients.get(cfg.id)!;
    return {
      network: cfg,
      getTransaction: (hash: string) =>
        this.withClient(client, () => client.server.getTransaction(hash)),
      getLedgerEntries: (...args: Parameters<RpcServer['getLedgerEntries']>) =>
        this.withClient(client, () => client.server.getLedgerEntries(...args)),
    };
  }

  listNetworks(): NetworkConfig[] {
    return [...this.networks.values()];
  }

  /** Legacy helpers default to the primary (testnet) client. */
  async getTransaction(hash: string): Promise<unknown> {
    return this.forNetwork(this.defaultNetwork).getTransaction(hash);
  }

  async getEvents(
    request: Parameters<RpcServer['getEvents']>[0],
  ): Promise<Awaited<ReturnType<RpcServer['getEvents']>>> {
    const cfg = requireNetwork(this.networks, String(this.defaultNetwork));
    const client = this.clients.get(cfg.id)!;
    return this.withClient(client, () => client.server.getEvents(request));
  }

  async getLedgerEntries(
    ...args: Parameters<RpcServer['getLedgerEntries']>
  ): Promise<unknown> {
    return this.forNetwork(this.defaultNetwork).getLedgerEntries(...args);
  }

  async simulateTransaction(
    ...args: Parameters<RpcServer['simulateTransaction']>
  ): Promise<Awaited<ReturnType<RpcServer['simulateTransaction']>>> {
    const cfg = requireNetwork(this.networks, String(this.defaultNetwork));
    const client = this.clients.get(cfg.id)!;
    return this.withClient(client, () =>
      client.server.simulateTransaction(...args),
    );
  }

  async getLatestLedger(): Promise<unknown> {
    const cfg = requireNetwork(this.networks, String(this.defaultNetwork));
    const client = this.clients.get(cfg.id)!;
    return this.withClient(client, () => client.server.getLatestLedger());
  }

  private async withClient<T>(
    client: { active: number; queue: Array<() => void>; server: RpcServer },
    fn: () => Promise<T>,
  ): Promise<T> {
    await this.acquire(client);
    try {
      return await this.withRetries(fn);
    } finally {
      this.release(client);
    }
  }

  private async withRetries<T>(fn: () => Promise<T>): Promise<T> {
    let last: unknown;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        return await fn();
      } catch (err) {
        last = err;
        const mapped = this.mapError(err);
        if (mapped instanceof RpcNotFoundError || this.isNonRetryable4xx(err)) {
          throw mapped;
        }
        if (attempt === MAX_RETRIES) throw mapped;
        await new Promise((r) => setTimeout(r, 50 * 2 ** attempt));
      }
    }
    throw this.mapError(last);
  }

  private isNonRetryable4xx(error: unknown): boolean {
    const status = this.getStatus(error);
    return (
      status !== undefined && status >= 400 && status < 500 && status !== 429
    );
  }

  private getStatus(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') return undefined;
    const anyErr = error as {
      status?: number;
      response?: { status?: number };
      code?: number;
    };
    return (
      anyErr.status ??
      anyErr.response?.status ??
      (typeof anyErr.code === 'number' ? anyErr.code : undefined)
    );
  }

  private mapError(error: unknown): Error {
    const status = this.getStatus(error);
    const message = error instanceof Error ? error.message : String(error);
    if (status === 404) return new RpcNotFoundError(message, error);
    if (status === 429) return new RpcRateLimitedError(message, error);
    if (status !== undefined && status >= 400 && status < 500)
      return error instanceof Error ? error : new Error(message);
    if (status !== undefined && status >= 500)
      return new RpcUnavailableError(message, error);
    return new RpcUnavailableError(message, error);
  }

  private acquire(client: {
    active: number;
    queue: Array<() => void>;
  }): Promise<void> {
    if (client.active < this.maxConcurrency) {
      client.active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      client.queue.push(() => {
        client.active += 1;
        resolve();
      });
    });
  }

  private release(client: { active: number; queue: Array<() => void> }): void {
    client.active = Math.max(0, client.active - 1);
    const next = client.queue.shift();
    if (next) next();
  }
}
