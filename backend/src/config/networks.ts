/**
 * Multi-network configuration (BE-103).
 *
 * NETWORKS=testnet,mainnet (comma-separated). For each name N, env vars are:
 *   ${N}_RPC_URL, ${N}_PASSPHRASE, ${N}_STORE_ID (and optional *_PROOF_REGISTRY_ID).
 * Legacy single-network vars (RPC_URL, STELLAR_NETWORK, STORE_CONTRACT_ID) map to testnet.
 */

export type NetworkId = 'testnet' | 'mainnet' | (string & {});

export interface NetworkConfig {
  id: NetworkId;
  rpcUrl: string;
  passphrase: string;
  storeId: string;
  proofRegistryId?: string;
}

export class NetworkConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkConfigError';
  }
}

function upper(id: string): string {
  return id.trim().toUpperCase().replace(/-/g, '_');
}

/**
 * Load per-network configuration from process.env.
 * Throws NetworkConfigError when a listed network is missing required fields.
 */
export function loadNetworkConfigs(
  envSource: NodeJS.ProcessEnv = process.env,
): Map<NetworkId, NetworkConfig> {
  const get = (key: string) => {
    const v = envSource[key];
    return v && String(v).trim() ? String(v).trim() : undefined;
  };

  const listRaw = get('NETWORKS') ?? 'testnet';
  const ids = listRaw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (ids.length === 0) {
    throw new NetworkConfigError('NETWORKS must list at least one network id');
  }

  if (ids.includes('mainnet')) {
    const missing = [
      !get('MAINNET_PASSPHRASE') && 'MAINNET_PASSPHRASE',
      !get('MAINNET_STORE_ID') &&
        !get('MAINNET_STORE_CONTRACT_ID') &&
        'MAINNET_STORE_ID',
      !get('MAINNET_RPC_URL') && 'MAINNET_RPC_URL',
    ].filter(Boolean);
    if (missing.length > 0) {
      throw new NetworkConfigError(
        `Incomplete mainnet configuration: missing ${missing.join(', ')}`,
      );
    }
  }

  const map = new Map<NetworkId, NetworkConfig>();

  for (const id of ids) {
    const u = upper(id);
    let rpcUrl = get(`${u}_RPC_URL`);
    let passphrase = get(`${u}_PASSPHRASE`);
    let storeId = get(`${u}_STORE_ID`) ?? get(`${u}_STORE_CONTRACT_ID`);
    const proofRegistryId =
      get(`${u}_PROOF_REGISTRY_ID`) ?? get(`${u}_PROOF_REGISTRY`);

    // Legacy single-network vars are the testnet fallback.
    if (id === 'testnet') {
      rpcUrl =
        rpcUrl ?? get('RPC_URL') ?? 'https://soroban-testnet.stellar.org';
      passphrase =
        passphrase ??
        get('STELLAR_NETWORK') ??
        'Test SDF Network ; September 2015';
      storeId =
        storeId ??
        get('STORE_CONTRACT_ID') ??
        get('QUID_STORE_ID') ??
        'CTESTSTOREXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
    }

    if (!rpcUrl) {
      throw new NetworkConfigError(
        `Missing ${u}_RPC_URL (or RPC_URL fallback for testnet)`,
      );
    }
    if (!passphrase) {
      throw new NetworkConfigError(
        `Missing ${u}_PASSPHRASE (or STELLAR_NETWORK fallback for testnet)`,
      );
    }
    if (!storeId) {
      throw new NetworkConfigError(
        `Missing ${u}_STORE_ID (or STORE_CONTRACT_ID fallback for testnet)`,
      );
    }

    map.set(id, {
      id,
      rpcUrl,
      passphrase,
      storeId,
      ...(proofRegistryId ? { proofRegistryId } : {}),
    });
  }

  return map;
}

export function requireNetwork(
  configs: Map<NetworkId, NetworkConfig>,
  id: string,
): NetworkConfig {
  const key = id.trim().toLowerCase();
  const cfg = configs.get(key);
  if (!cfg) {
    throw new NetworkConfigError(
      `Network "${id}" is not configured. Known: ${[...configs.keys()].join(', ')}`,
    );
  }
  return cfg;
}

/** Assert mission network matches the RPC client network (no cross-network proofs). */
export function assertSameNetwork(
  missionNetwork: string,
  rpcNetwork: string,
): void {
  if (missionNetwork.trim().toLowerCase() !== rpcNetwork.trim().toLowerCase()) {
    throw new NetworkConfigError(
      `Mission network "${missionNetwork}" does not match RPC network "${rpcNetwork}"`,
    );
  }
}
