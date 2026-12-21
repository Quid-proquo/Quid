import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  buildSpendHistory,
  computeMissionEscrow,
  csvCell,
  formatUnits,
  loadEscrowOverview,
  spendHistoryToCsv,
  type CreatorMissionRef,
  type EscrowReaders,
  type OnChainMission,
} from "@/features/wallet/creator-escrow";
import { EscrowOverview } from "@/features/wallet/EscrowOverview";
import { decodeMission } from "@/lib/escrow-reads";
import { ApiError } from "@/lib/api/errors";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

const TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const XLM = BigInt(10_000_000); // 1 XLM in stroops

/**
 * Fixture missions as the contract's `get_mission` returns them, decoded from
 * native scVal output. Expected figures follow the contract:
 * funded = reward * max; released = reward * participants_count;
 * open missions hold the rest; cancelled ones refunded it.
 */
const CHAIN: Record<string, unknown> = {
  "1": { id: BigInt(1), reward_token: TOKEN, reward_amount: BigInt(5) * XLM, max_participants: 10, participants_count: 3, status: ["Open"] },
  "2": { id: BigInt(2), reward_token: TOKEN, reward_amount: BigInt(20) * XLM, max_participants: 2, participants_count: 2, status: ["Completed"] },
  "3": { id: BigInt(3), reward_token: TOKEN, reward_amount: BigInt(1) * XLM, max_participants: 4, participants_count: 1, status: ["Cancelled"] },
  "4": { id: BigInt(4), reward_token: TOKEN, reward_amount: BigInt(25_000_001), max_participants: 2, participants_count: 0, status: ["Paused"] },
};

const refs: CreatorMissionRef[] = [
  { id: "a", title: "Swap flow", onChainId: "1", createdAt: "2026-12-01T00:00:00Z", pendingSubmissions: 4 },
  { id: "b", title: "Onboarding", onChainId: "2", createdAt: "2026-11-01T00:00:00Z", pendingSubmissions: 0 },
  { id: "c", title: "Cancelled one", onChainId: "3", createdAt: "2026-10-01T00:00:00Z", pendingSubmissions: 2 },
  { id: "d", title: "Odd amount", onChainId: "4", createdAt: "2026-12-10T00:00:00Z", pendingSubmissions: 5 },
  { id: "e", title: "Draft", onChainId: null, createdAt: "2026-12-12T00:00:00Z", pendingSubmissions: 0 },
];

const readers: EscrowReaders = {
  readMission: async (id) => decodeMission(CHAIN[id]),
  // 1% fee, like a fee collector configured at 100 bps.
  readFee: async (_token, gross) => gross / BigInt(100),
};

describe("FE-078 escrow accounting matches on-chain reads", () => {
  it("decodes get_mission output", () => {
    expect(decodeMission(CHAIN["1"])).toEqual<OnChainMission>({
      id: "1",
      rewardToken: TOKEN,
      rewardAmount: BigInt(5) * XLM,
      maxParticipants: 10,
      participantsCount: 3,
      status: "Open",
    });
  });

  it("computes per-mission and total escrow for the fixtures", async () => {
    const data = await loadEscrowOverview(refs, readers);
    const byId = Object.fromEntries(data.missions.map((m) => [m.missionId, m]));

    expect(byId.a).toMatchObject({ funded: BigInt(50) * XLM, released: BigInt(15) * XLM, locked: BigInt(35) * XLM, refunded: BigInt(0), pendingPayouts: BigInt(20) * XLM, fee: BigInt(5_000_000) });
    expect(byId.b).toMatchObject({ funded: BigInt(40) * XLM, released: BigInt(40) * XLM, locked: BigInt(0), pendingPayouts: BigInt(0) });
    expect(byId.c).toMatchObject({ funded: BigInt(4) * XLM, released: BigInt(1) * XLM, locked: BigInt(0), refunded: BigInt(3) * XLM, pendingPayouts: BigInt(0) });
    // Pending is capped at the open slots (2), not the 5 pending submissions.
    expect(byId.d).toMatchObject({ funded: BigInt(50_000_002), locked: BigInt(50_000_002), pendingPayouts: BigInt(50_000_002) });

    expect(data.totals).toHaveLength(1);
    expect(data.totals[0]).toMatchObject({
      locked: BigInt(35) * XLM + BigInt(50_000_002),
      released: BigInt(56) * XLM,
      refunded: BigInt(3) * XLM,
      fees: (BigInt(50) * XLM) / BigInt(100) + (BigInt(40) * XLM) / BigInt(100) + (BigInt(4) * XLM) / BigInt(100) + BigInt(50_000_002) / BigInt(100),
    });
    expect(data.unpublished.map((r) => r.id)).toEqual(["e"]);
  });

  it("reports missions whose read failed and treats fee read errors as zero", async () => {
    const data = await loadEscrowOverview(refs.slice(0, 2), {
      readMission: async (id) => {
        if (id === "2") throw new Error("rpc down");
        return decodeMission(CHAIN[id]);
      },
      readFee: async () => {
        throw new Error("no collector");
      },
    });
    expect(data.failed.map((r) => r.id)).toEqual(["b"]);
    expect(data.missions[0].fee).toBe(BigInt(0));
  });

  it("formats base units exactly", () => {
    expect(formatUnits(BigInt(25_000_001))).toBe("2.5000001");
    expect(formatUnits(BigInt(12_345_670_000_000))).toBe("1,234,567");
    expect(formatUnits(-BigInt(30_000_000))).toBe("-3");
  });
});

describe("FE-078 spend history CSV", () => {
  it("lists funding, fees, payouts and refunds, newest first", () => {
    const rows = refs.slice(0, 3).map((ref) => computeMissionEscrow(ref, decodeMission(CHAIN[ref.onChainId!]), BigInt(1000)));
    const history = buildSpendHistory(rows);
    expect(history[0].missionTitle).toBe("Swap flow");
    expect(history.filter((h) => h.kind === "refund")).toEqual([
      expect.objectContaining({ missionTitle: "Cancelled one", amount: -BigInt(3) * XLM }),
    ]);

    const csv = spendHistoryToCsv(history, () => "XLM");
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("date,mission_id,on_chain_id,mission_title,type,token,amount");
    expect(lines).toContain("2026-12-01T00:00:00Z,a,1,Swap flow,Escrow funded,XLM,50");
    expect(lines).toContain("2026-10-01T00:00:00Z,c,3,Cancelled one,Unused escrow refunded,XLM,-3");
  });

  it("quotes cells and neutralises formulas", () => {
    expect(csvCell('Say "hi", ok')).toBe('"Say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-3")).toBe("-3");
  });
});

describe("FE-078 EscrowOverview states", () => {
  it("shows loading, error with retry, empty and data", async () => {
    const { rerender } = render(<EscrowOverview data={null} loading error={null} onRetry={vi.fn()} />);
    expect(screen.getByLabelText("Loading escrow overview")).toBeInTheDocument();

    const retry = vi.fn();
    rerender(<EscrowOverview data={null} loading={false} error={new ApiError({ status: 500, code: "INTERNAL_ERROR" })} onRetry={retry} />);
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();

    rerender(<EscrowOverview data={{ missions: [], totals: [], history: [], unpublished: [], failed: [] }} loading={false} error={null} onRetry={vi.fn()} />);
    expect(screen.getByText("Nothing in escrow")).toBeInTheDocument();

    const data = await loadEscrowOverview(refs, readers);
    rerender(<EscrowOverview data={data} loading={false} error={null} onRetry={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId("total-locked")).toHaveTextContent("40.0000002"));
    expect(screen.getByRole("link", { name: "Swap flow" })).toHaveAttribute("href", "/creator/missions/a");
  });

  it("exports the CSV", async () => {
    const data = await loadEscrowOverview(refs, readers);
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<EscrowOverview data={data} loading={false} error={null} onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
  });
});
