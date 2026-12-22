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
    this.maxConcurrency =
      Number(this.config.get<string>('RPC_MAX_CONCURRENCY')) ||
      DEFAULT_MAX_CONCURRENCY;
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
        const status = (err as { status?: number })?.status;
        if (status === 404) throw new RpcNotFoundError(String(err));
        if (status === 400) throw err;
        if (status === 429) {
          if (attempt === MAX_RETRIES)
            throw new RpcRateLimitedError(String(err));
        } else if (status === 503) {
          if (attempt === MAX_RETRIES)
            throw new RpcUnavailableError(String(err));
          continue;
        } else if (attempt === MAX_RETRIES) {
          throw new RpcUnavailableError(String(err));
        }
        await new Promise((r) => setTimeout(r, 50 * 2 ** attempt));
      }
    }
    throw new RpcUnavailableError(String(last));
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
