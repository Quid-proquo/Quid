/**
 * FE-078: creator escrow accounting.
 *
 * All figures come from the on-chain `Mission` (quid-store `get_mission`),
 * mirroring the contract exactly:
 * - `create_mission` locks `reward_amount * max_participants` (plus a protocol
 *   fee forwarded to the fee vault, never held in escrow);
 * - each `payout_participant` releases `reward_amount` and bumps
 *   `participants_count`;
 * - `cancel_mission` / `expire_mission` refund the unused slots and set the
 *   mission to Cancelled, so a closed mission holds nothing.
 *
 * Amounts are integer base units (stroops, 7 decimals) held as BigInt so totals
 * never lose precision.
 */

export type OnChainMissionStatus = "Open" | "Started" | "Paused" | "Completed" | "Cancelled";

export interface OnChainMission {
  id: string;
  rewardToken: string;
  rewardAmount: bigint;
  maxParticipants: number;
  participantsCount: number;
  status: OnChainMissionStatus;
}

export interface CreatorMissionRef {
  /** Backend id, used for links. */
  id: string;
  title: string;
  onChainId: string | null;
  createdAt: string;
  /** Pending (unreviewed) submissions, from the backend. */
  pendingSubmissions: number;
}

export interface MissionEscrow {
  missionId: string;
  onChainId: string;
  title: string;
  token: string;
  status: OnChainMissionStatus;
  createdAt: string;
  funded: bigint;
  released: bigint;
  refunded: bigint;
  locked: bigint;
  pendingPayouts: bigint;
  fee: bigint;
}

export interface TokenTotals {
  token: string;
  funded: bigint;
  released: bigint;
  refunded: bigint;
  locked: bigint;
  pendingPayouts: bigint;
  fees: bigint;
}

const HOLDS_ESCROW: ReadonlySet<OnChainMissionStatus> = new Set(["Open", "Started", "Paused"]);

export function computeMissionEscrow(
  ref: CreatorMissionRef,
  chain: OnChainMission,
  fee: bigint,
): MissionEscrow {
  const max = BigInt(Math.max(0, chain.maxParticipants));
  const paid = BigInt(Math.max(0, Math.min(chain.participantsCount, chain.maxParticipants)));
  const reward = chain.rewardAmount < BigInt(0) ? BigInt(0) : chain.rewardAmount;
  const funded = reward * max;
  const released = reward * paid;
  const unused = funded - released;
  const holds = HOLDS_ESCROW.has(chain.status);
  const locked = holds ? unused : BigInt(0);
  const refunded = chain.status === "Cancelled" ? unused : BigInt(0);
  const openSlots = max - paid;
  const pendingCount = BigInt(Math.max(0, ref.pendingSubmissions));
  const pendingPayouts = holds ? reward * (pendingCount < openSlots ? pendingCount : openSlots) : BigInt(0);

  return {
    missionId: ref.id,
    onChainId: chain.id,
    title: ref.title,
    token: chain.rewardToken,
    status: chain.status,
    createdAt: ref.createdAt,
    funded,
    released,
    refunded,
    locked,
    pendingPayouts,
    fee,
  };
}

export function totalsByToken(rows: MissionEscrow[]): TokenTotals[] {
  const map = new Map<string, TokenTotals>();
  for (const row of rows) {
    const t =
      map.get(row.token) ??
      { token: row.token, funded: BigInt(0), released: BigInt(0), refunded: BigInt(0), locked: BigInt(0), pendingPayouts: BigInt(0), fees: BigInt(0) };
    t.funded += row.funded;
    t.released += row.released;
    t.refunded += row.refunded;
    t.locked += row.locked;
    t.pendingPayouts += row.pendingPayouts;
    t.fees += row.fee;
    map.set(row.token, t);
  }
  return [...map.values()];
}

export const TOKEN_DECIMALS = 7;

/** Exact decimal string for base units (no float rounding). */
export function formatUnits(value: bigint, decimals = TOKEN_DECIMALS): string {
  const negative = value < BigInt(0);
  const abs = negative ? -value : value;
  const base = BigInt(10) ** BigInt(decimals);
  const whole = abs / base;
  const fraction = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  const wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${wholeText}${fraction ? `.${fraction}` : ""}`;
}

/** Same, without thousands separators, for CSV. */
export function formatUnitsPlain(value: bigint, decimals = TOKEN_DECIMALS): string {
  return formatUnits(value, decimals).replace(/,/g, "");
}

// ---- Spend history & CSV ---------------------------------------------------

export type SpendKind = "escrow_funded" | "protocol_fee" | "payouts_released" | "refund";

export interface SpendEntry {
  date: string;
  missionId: string;
  onChainId: string;
  missionTitle: string;
  kind: SpendKind;
  token: string;
  /** Positive = money out of the creator's wallet; negative = back in. */
  amount: bigint;
}

export const SPEND_LABELS: Record<SpendKind, string> = {
  escrow_funded: "Escrow funded",
  protocol_fee: "Protocol fee",
  payouts_released: "Payouts released from escrow",
  refund: "Unused escrow refunded",
};

export function buildSpendHistory(rows: MissionEscrow[]): SpendEntry[] {
  const out: SpendEntry[] = [];
  for (const row of rows) {
    const base = { date: row.createdAt, missionId: row.missionId, onChainId: row.onChainId, missionTitle: row.title, token: row.token };
    out.push({ ...base, kind: "escrow_funded", amount: row.funded });
    if (row.fee > BigInt(0)) out.push({ ...base, kind: "protocol_fee", amount: row.fee });
    if (row.released > BigInt(0)) out.push({ ...base, kind: "payouts_released", amount: row.released });
    if (row.refunded > BigInt(0)) out.push({ ...base, kind: "refund", amount: -row.refunded });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** RFC 4180 quoting, plus a guard against spreadsheet formula injection. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function spendHistoryToCsv(entries: SpendEntry[], tokenLabel: (token: string) => string = (t) => t): string {
  const header = ["date", "mission_id", "on_chain_id", "mission_title", "type", "token", "amount"];
  const lines = entries.map((e) =>
    [e.date, e.missionId, e.onChainId, e.missionTitle, SPEND_LABELS[e.kind], tokenLabel(e.token), formatUnitsPlain(e.amount)]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}

// ---- Loading ---------------------------------------------------------------

export interface EscrowReaders {
  readMission: (onChainId: string) => Promise<OnChainMission>;
  /** Protocol fee charged on `gross` at creation; 0 when no collector is set. */
  readFee: (token: string, gross: bigint) => Promise<bigint>;
}

export interface EscrowOverviewData {
  missions: MissionEscrow[];
  totals: TokenTotals[];
  history: SpendEntry[];
  /** Missions not yet published on-chain (no escrow). */
  unpublished: CreatorMissionRef[];
  /** Missions whose on-chain read failed. */
  failed: CreatorMissionRef[];
}

export async function loadEscrowOverview(
  refs: CreatorMissionRef[],
  readers: EscrowReaders,
): Promise<EscrowOverviewData> {
  const unpublished = refs.filter((r) => !r.onChainId);
  const published = refs.filter((r) => r.onChainId);
  const failed: CreatorMissionRef[] = [];
  const missions: MissionEscrow[] = [];

  const results = await Promise.allSettled(
    published.map(async (ref) => {
      const chain = await readers.readMission(ref.onChainId as string);
      const gross = chain.rewardAmount * BigInt(Math.max(0, chain.maxParticipants));
      let fee = BigInt(0);
      try {
        fee = await readers.readFee(chain.rewardToken, gross);
      } catch {
        fee = BigInt(0);
      }
      return computeMissionEscrow(ref, chain, fee);
    }),
  );
  results.forEach((result, index) => {
    if (result.status === "fulfilled") missions.push(result.value);
    else failed.push(published[index]);
  });

  return { missions, totals: totalsByToken(missions), history: buildSpendHistory(missions), unpublished, failed };
}
