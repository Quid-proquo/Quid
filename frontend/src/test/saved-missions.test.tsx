import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";
import {
  loadSavedMissions,
  resetSavedMissionsStore,
  savedMissionsApi,
  toggleSavedMission,
} from "@/features/missions/saved-missions-store";
import { formatDeadline } from "@/features/missions/deadline";
import type { SavedMission } from "@/lib/saved-missions-api";

const wallet = { publicKey: "GHUNTER" as string | undefined };
vi.mock("@/context/WalletProvider", () => ({ useWallet: () => wallet }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/context/ToastContext", () => ({ toast }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { SaveButton } from "@/features/missions/SaveButton";
import SavedMissionsPage from "@/app/hunter/saved/page";

const item = (id: string, deadline: string | null = null): SavedMission => ({
  missionId: id,
  savedAt: "2026-12-20T00:00:00.000Z",
  mission: { id, title: `Mission ${id}`, status: "OPEN", rewardAmount: "50", rewardToken: "XLM", deadline },
});

beforeEach(() => {
  resetSavedMissionsStore();
  wallet.publicKey = "GHUNTER";
  vi.restoreAllMocks();
  toast.success.mockReset();
  toast.error.mockReset();
  toast.info.mockReset();
});
afterEach(() => resetSavedMissionsStore());

describe("FE-042 formatDeadline", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  it("describes the time left", () => {
    expect(formatDeadline(null, now)).toEqual({ label: "No deadline", urgent: false, closed: false });
    expect(formatDeadline("2026-12-20T11:00:00Z", now).closed).toBe(true);
    expect(formatDeadline("2026-12-20T17:00:00Z", now)).toEqual({ label: "Closes in 5h", urgent: true, closed: false });
    expect(formatDeadline("2026-12-23T12:00:00Z", now)).toEqual({ label: "Closes in 3d", urgent: false, closed: false });
  });
});

describe("FE-042 saved missions store", () => {
  it("toggles optimistically and confirms with the server", async () => {
    vi.spyOn(savedMissionsApi, "listSavedMissions").mockResolvedValue([]);
    let resolveSave: () => void = () => {};
    vi.spyOn(savedMissionsApi, "saveMission").mockImplementation(() => new Promise<void>((r) => (resolveSave = r)));

    render(<SaveButton missionId="m1" missionTitle="Alpha" />);
    const button = await screen.findByRole("button", { name: "Save Alpha" });
    await waitFor(() => expect(savedMissionsApi.listSavedMissions).toHaveBeenCalledWith("GHUNTER"));

    fireEvent.click(button);
    // Flipped before the server answered.
    expect(await screen.findByRole("button", { name: "Unsave Alpha" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => resolveSave());
    expect(savedMissionsApi.saveMission).toHaveBeenCalledWith("GHUNTER", "m1");
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });

  it("rolls back and shows a mapped error when the server refuses", async () => {
    vi.spyOn(savedMissionsApi, "listSavedMissions").mockResolvedValue([item("m1")]);
    vi.spyOn(savedMissionsApi, "unsaveMission").mockRejectedValue(new ApiError({ status: 500, code: "INTERNAL_ERROR" }));

    render(<SaveButton missionId="m1" missionTitle="Alpha" />);
    const button = await screen.findByRole("button", { name: "Unsave Alpha" });
    fireEvent.click(button);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Something went wrong on our side"));
    expect(screen.getByRole("button", { name: "Unsave Alpha" })).toHaveAttribute("aria-pressed", "true");
  });

  it("asks for a wallet instead of calling the API", async () => {
    wallet.publicKey = undefined;
    const save = vi.spyOn(savedMissionsApi, "saveMission");
    render(<SaveButton missionId="m1" />);
    fireEvent.click(screen.getByRole("button", { name: "Save mission" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps state per wallet", async () => {
    vi.spyOn(savedMissionsApi, "listSavedMissions").mockImplementation(async (address) =>
      address === "GA" ? [item("a")] : [],
    );
    vi.spyOn(savedMissionsApi, "saveMission").mockResolvedValue();
    await loadSavedMissions("GA");
    await toggleSavedMission("GB", "b");
    await loadSavedMissions("GA");
    // Switching wallets resets: GA's list is reloaded from the server.
    expect(savedMissionsApi.listSavedMissions).toHaveBeenLastCalledWith("GA");
  });
});

describe("FE-042 saved missions page", () => {
  it("shows the loading, then the list with deadlines", async () => {
    const soon = new Date(Date.now() + 3 * 3_600_000).toISOString();
    vi.spyOn(savedMissionsApi, "listSavedMissions").mockResolvedValue([item("m1", soon), item("m2")]);
    render(<SavedMissionsPage />);
    expect(await screen.findByText("Mission m1")).toBeInTheDocument();
    expect(screen.getByText(/Closes in [23]h/)).toBeInTheDocument();
    expect(screen.getByText("No deadline")).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    vi.spyOn(savedMissionsApi, "listSavedMissions").mockResolvedValue([]);
    render(<SavedMissionsPage />);
    expect(await screen.findByText("No saved missions yet")).toBeInTheDocument();
  });

  it("shows a mapped error and retries", async () => {
    const list = vi
      .spyOn(savedMissionsApi, "listSavedMissions")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce([item("m1")]);
    render(<SavedMissionsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Can’t reach Quid");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Mission m1")).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("asks to connect a wallet when none is connected", () => {
    wallet.publicKey = undefined;
    render(<SavedMissionsPage />);
    expect(screen.getByText("Connect your wallet")).toBeInTheDocument();
  });
});
