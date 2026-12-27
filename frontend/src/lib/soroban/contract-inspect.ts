import { contract, Networks, rpc, StrKey } from "@stellar/stellar-sdk";
import type { ProofNetwork } from "@/components/creator/missions/wizard/types";

const DEFAULT_TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";

export function isContractStrKey(value: string): boolean {
  return StrKey.isValidContract(value.trim());
}

export function getMissionNetwork(): ProofNetwork {
  return process.env.NEXT_PUBLIC_STELLAR_NETWORK === Networks.PUBLIC
    ? "mainnet"
    : "testnet";
}

/** Reads a deployed contract's WASM spec and returns its exported functions. */
export async function inspectContractFunctions(
  contractId: string,
  network: ProofNetwork,
): Promise<string[]> {
  const normalizedId = contractId.trim();
  if (!isContractStrKey(normalizedId)) {
    throw new Error("Enter a valid Soroban contract ID (C-strkey).");
  }
  if (network !== getMissionNetwork()) {
    throw new Error(`Choose ${getMissionNetwork()} to match this mission.`);
  }

  const rpcUrl =
    process.env.NEXT_PUBLIC_SOROBAN_RPC_URL ?? DEFAULT_TESTNET_RPC_URL;
  const server = new rpc.Server(rpcUrl, { timeout: 8_000 });
  // The SDK reads the contract instance entry and then the referenced WASM
  // code entry through Soroban RPC getLedgerEntries.
  const wasm = await server.getContractWasmByContractId(normalizedId);
  const spec = contract.Spec.fromWasm(wasm);
  const functions = spec
    .funcs()
    .map((entry) => entry.name().toString())
    .filter((name) => name !== "__constructor");

  return [...new Set(functions)].sort((left, right) =>
    left.localeCompare(right),
  );
}
