import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, HttpError, type MissionDetailDto, type MissionSubmissionDto } from "@/lib/api/endpoints";
import { makeQueryClient, shouldRetryQuery } from "@/lib/query/client";
import { hunterKeys, missionKeys } from "@/lib/query/keys";
import { invalidateAfterReview } from "@/lib/query/missions";
import { ApiSessionExpiredError } from "@/lib/api/client";

const wallet = { publicKey: "GOWNER" as string | undefined };
vi.mock("@/context/WalletProvider", () => ({ useWallet: () => wallet }));

import { useMissionData } from "@/app/hooks/useMissionData";

const mission: MissionDetailDto = {
  id: "m1",
  title: "Swap flow",
  aiSummary: "Test swaps",
  rewardAmount: "10",
  maxParticipants: 3,
  status: "OPEN",
  onChainId: "7",
  ownerAddress: "GOWNER",
  metadata: { deadline: "2027-01-01T00:00:00.000Z" },
};
const sub: MissionSubmissionDto = {
  id: "s1",
  hunterAddress: "GHUNTERAAAAAAAAAA",
  textPayload: "Broken button",
  ipfsCid: "Qm",
  status: "PENDING",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function wrapperWith(client = makeQueryClient()) {
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, Wrapper };
}

afterEach(() => {
  vi.restoreAllMocks();
  wallet.publicKey = "GOWNER";
});

describe("FE-085 query defaults", () => {
  it("does not retry client errors or expired sessions, retries transient ones twice", () => {
    expect(shouldRetryQuery(0, new HttpError(404, "x"))).toBe(false);
    expect(shouldRetryQuery(0, new ApiSessionExpiredError())).toBe(false);
    expect(shouldRetryQuery(0, new HttpError(503, "x"))).toBe(true);
    expect(shouldRetryQuery(1, new TypeError("Failed to fetch"))).toBe(true);
    expect(shouldRetryQuery(2, new TypeError("Failed to fetch"))).toBe(false);
  });

  it("uses a 30s stale time and no refetch on focus", () => {
    const defaults = makeQueryClient().getDefaultOptions().queries;
    expect(defaults?.staleTime).toBe(30_000);
    expect(defaults?.refetchOnWindowFocus).toBe(false);
  });
});

describe("FE-085 key factories", () => {
  it("nests keys so a domain can be invalidated at once", () => {
    expect(missionKeys.detail("m1")).toEqual(["missions", "detail", "m1"]);
    expect(missionKeys.submissions("m1", "G")).toEqual(["missions", "submissions", "m1", "G"]);
    expect(missionKeys.list({ status: "OPEN" })).toEqual(["missions", "list", { status: "OPEN" }]);
    expect(hunterKeys.submissions("G")).toEqual(["hunter", "submissions", "G", "all"]);
  });
});

describe("FE-085 useMissionData on TanStack Query", () => {
  it("loads the mission and the owner's submissions", async () => {
    vi.spyOn(api.missions, "get").mockResolvedValue(mission);
    vi.spyOn(api.missions, "submissions").mockResolvedValue({
      items: [sub],
      nextCursor: null,
      hasMore: false,
      totalCount: 1,
    });
    const { Wrapper } = wrapperWith();
    const { result } = renderHook(() => useMissionData("m1"), { wrapper: Wrapper });

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(result.current.submissions).toHaveLength(1));
    expect(result.current.mission).toMatchObject({ id: "m1", missionId: 7, status: "active", reward: 10 });
    expect(result.current.submissions[0]).toMatchObject({ id: "s1", status: "pending", content: "Broken button" });
    expect(api.missions.submissions).toHaveBeenCalledWith(
      "m1",
      "GOWNER",
      null,
      expect.any(AbortSignal),
    );
  });

  it("treats a 403 on submissions as an empty list, not a page error", async () => {
    vi.spyOn(api.missions, "get").mockResolvedValue(mission);
    vi.spyOn(api.missions, "submissions").mockRejectedValue(new HttpError(403, "forbidden"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { Wrapper } = wrapperWith();
    const { result } = renderHook(() => useMissionData("m1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.mission).not.toBeNull());
    expect(result.current.error).toBeNull();
    expect(result.current.submissions).toEqual([]);
  });

  it("does not request submissions without a wallet", async () => {
    wallet.publicKey = undefined;
    vi.spyOn(api.missions, "get").mockResolvedValue(mission);
    const subs = vi.spyOn(api.missions, "submissions");
    const { Wrapper } = wrapperWith();
    const { result } = renderHook(() => useMissionData("m1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.mission).not.toBeNull());
    expect(subs).not.toHaveBeenCalled();
  });

  it("reports a missing mission as an error", async () => {
    vi.spyOn(api.missions, "get").mockResolvedValue(null);
    vi.spyOn(api.missions, "submissions").mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
      totalCount: 0,
    });
    const { Wrapper } = wrapperWith();
    const { result } = renderHook(() => useMissionData("nope"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.error).toMatch(/404/));
    expect(result.current.mission).toBeNull();
  });

  it("refetches submissions after a review is invalidated", async () => {
    vi.spyOn(api.missions, "get").mockResolvedValue(mission);
    const subs = vi
      .spyOn(api.missions, "submissions")
      .mockResolvedValueOnce({
        items: [sub],
        nextCursor: null,
        hasMore: false,
        totalCount: 1,
      })
      .mockResolvedValueOnce({
        items: [{ ...sub, status: "PAID" }],
        nextCursor: null,
        hasMore: false,
        totalCount: 1,
      });
    const { client, Wrapper } = wrapperWith();
    const { result } = renderHook(() => useMissionData("m1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.submissions).toHaveLength(1));

    await invalidateAfterReview(client, "m1");
    await waitFor(() => expect(subs).toHaveBeenCalledTimes(2));
  });
});
