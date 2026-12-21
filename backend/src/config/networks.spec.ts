import {
  assertSameNetwork,
  loadNetworkConfigs,
  NetworkConfigError,
  requireNetwork,
} from './networks';

describe('loadNetworkConfigs (BE-103)', () => {
  const base = {
    NETWORKS: 'testnet',
    RPC_URL: 'https://soroban-testnet.stellar.org',
    STELLAR_NETWORK: 'Test SDF Network ; September 2015',
    STORE_CONTRACT_ID: 'CTESTSTOREXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
  };

  it('loads testnet from legacy single-network env vars', () => {
    const map = loadNetworkConfigs(base as NodeJS.ProcessEnv);
    expect(map.size).toBe(1);
    const t = map.get('testnet')!;
    expect(t.rpcUrl).toContain('testnet');
    expect(t.storeId).toBe(base.STORE_CONTRACT_ID);
  });

  it('loads testnet and mainnet side by side', () => {
    const map = loadNetworkConfigs({
      NETWORKS: 'testnet,mainnet',
      TESTNET_RPC_URL: 'https://soroban-testnet.stellar.org',
      TESTNET_PASSPHRASE: 'Test SDF Network ; September 2015',
      TESTNET_STORE_ID: 'CTEST',
      MAINNET_RPC_URL: 'https://soroban-mainnet.stellar.org',
      MAINNET_PASSPHRASE: 'Public Global Stellar Network ; September 2015',
      MAINNET_STORE_ID: 'CMAIN',
    } as NodeJS.ProcessEnv);
    expect(map.get('mainnet')!.storeId).toBe('CMAIN');
    expect(map.get('testnet')!.storeId).toBe('CTEST');
  });

  it('throws when mainnet is listed but incomplete', () => {
    expect(() =>
      loadNetworkConfigs({
        NETWORKS: 'testnet,mainnet',
        ...base,
        MAINNET_RPC_URL: 'https://mainnet',
        // missing passphrase + store
      } as NodeJS.ProcessEnv),
    ).toThrow(NetworkConfigError);
  });

  it('requireNetwork rejects unknown ids', () => {
    const map = loadNetworkConfigs(base as NodeJS.ProcessEnv);
    expect(() => requireNetwork(map, 'mainnet')).toThrow(/not configured/);
  });

  it('assertSameNetwork blocks cross-network proof verification', () => {
    expect(() => assertSameNetwork('mainnet', 'testnet')).toThrow(
      /does not match/,
    );
    expect(() => assertSameNetwork('mainnet', 'mainnet')).not.toThrow();
  });
});
