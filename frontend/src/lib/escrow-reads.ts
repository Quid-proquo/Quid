import {
  Address,
  Contract,
  Horizon,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  type xdr,
} from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE } from "@/lib/freighter-wallet";
import { assertKnownContract } from "@/lib/contract-allowlist";
import type { EscrowReaders, OnChainMission, OnChainMissionStatus } from "@/features/wallet/creator-escrow";

/**
 * FE-078: read-only quid-store / fee-collector reads for the creator wallet.
 * Simulation only — no signature prompt, nothing is submitted.
 */

const RPC_URL = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org";
const HORIZON_URL = process.env.NEXT_PUBLIC_HORIZON_URL || "https://horizon-testnet.stellar.org";

async function simulate(contractId: string, method: string, args: xdr.ScVal[], reader: string): Promise<unknown> {
  const rpcServer = new rpc.Server(RPC_URL);
  const account = await new Horizon.Server(HORIZON_URL).loadAccount(reader);
  const tx = new TransactionBuilder(account, { fee: "100000", networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60)
    .build();
  const sim = await rpcServer.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) throw new Error(`${method} simulation failed`);
  const retval = sim.result?.retval;
  return retval ? scValToNative(retval) : undefined;
}

const STATUSES: OnChainMissionStatus[] = ["Open", "Started", "Paused", "Completed", "Cancelled"];

/** Decode the native form of a Soroban `MissionStatus` enum (`["Open"]` or `"Open"`). */
export function decodeStatus(value: unknown): OnChainMissionStatus {
  const raw = Array.isArray(value) ? value[0] : value;
  const name = typeof raw === "string" ? raw : String(raw ?? "");
  const match = STATUSES.find((s) => s.toLowerCase() === name.toLowerCase());
  if (!match) throw new Error(`Unknown mission status ${name}`);
  return match;
}

export function decodeMission(native: unknown): OnChainMission {
  const m = native as Record<string, unknown>;
  return {
    id: String(m.id),
    rewardToken: String(m.reward_token),
    rewardAmount: BigInt(m.reward_amount as bigint | number | string),
    maxParticipants: Number(m.max_participants),
    participantsCount: Number(m.participants_count),
    status: decodeStatus(m.status),
  };
}

export function createEscrowReaders(readerAddress: string): EscrowReaders {
  const storeId = () => assertKnownContract(process.env.NEXT_PUBLIC_QUID_STORE_ID, "quid-store");
  let collector: Promise<string | null> | null = null;
  const getCollector = () =>
    (collector ??= simulate(storeId(), "get_fee_collector", [], readerAddress)
      .then((value) => (value ? String(value) : null))
      .catch(() => null));

  return {
    readMission: async (onChainId) =>
      decodeMission(await simulate(storeId(), "get_mission", [nativeToScVal(BigInt(onChainId), { type: "u64" })], readerAddress)),
    readFee: async (token, gross) => {
      const feeCollector = await getCollector();
      if (!feeCollector) return BigInt(0);
      const fee = await simulate(
        feeCollector,
        "compute_fee_for",
        [new Address(token).toScVal(), nativeToScVal(gross, { type: "i128" })],
        readerAddress,
      );
      return BigInt((fee as bigint | number | string | undefined) ?? 0);
    },
  };
}
