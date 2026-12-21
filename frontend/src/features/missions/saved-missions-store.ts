"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  listSavedMissions,
  saveMission,
  unsaveMission,
  type SavedMission,
} from "@/lib/saved-missions-api";

/**
 * FE-042: one shared saved-missions state per wallet, so every SaveButton on
 * the page (cards and detail) shows the same value and toggles optimistically.
 */

type Status = "idle" | "loading" | "ready" | "error";

interface State {
  address: string | null;
  status: Status;
  items: SavedMission[];
  ids: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  error: unknown;
}

const EMPTY: State = {
  address: null,
  status: "idle",
  items: [],
  ids: new Set(),
  pending: new Set(),
  error: null,
};

let state: State = EMPTY;
const listeners = new Set<() => void>();

function setState(next: Partial<State>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => state;
const getServerSnapshot = () => EMPTY;

export const savedMissionsApi = {
  listSavedMissions,
  saveMission,
  unsaveMission,
};

/** Load (or reload) the saved list for a wallet. */
export async function loadSavedMissions(address: string): Promise<void> {
  if (state.address !== address) {
    setState({ ...EMPTY, address });
  }
  setState({ status: "loading", error: null });
  try {
    const items = await savedMissionsApi.listSavedMissions(address);
    if (state.address !== address) return;
    setState({ status: "ready", items, ids: new Set(items.map((item) => item.missionId)) });
  } catch (error) {
    if (state.address !== address) return;
    setState({ status: "error", error });
  }
}

/**
 * Flip a mission's saved state immediately, then confirm with the server.
 * On failure the change is rolled back and the error is rethrown.
 */
export async function toggleSavedMission(address: string, missionId: string): Promise<boolean> {
  if (state.address !== address) setState({ ...EMPTY, address });
  if (state.pending.has(missionId)) return state.ids.has(missionId);

  const wasSaved = state.ids.has(missionId);
  const ids = new Set(state.ids);
  if (wasSaved) ids.delete(missionId);
  else ids.add(missionId);
  const previousItems = state.items;
  setState({
    ids,
    items: wasSaved ? state.items.filter((item) => item.missionId !== missionId) : state.items,
    pending: new Set([...state.pending, missionId]),
  });

  try {
    if (wasSaved) await savedMissionsApi.unsaveMission(address, missionId);
    else await savedMissionsApi.saveMission(address, missionId);
    return !wasSaved;
  } catch (error) {
    const rollback = new Set(state.ids);
    if (wasSaved) rollback.add(missionId);
    else rollback.delete(missionId);
    setState({ ids: rollback, items: previousItems });
    throw error;
  } finally {
    const pending = new Set(state.pending);
    pending.delete(missionId);
    setState({ pending });
  }
}

export function resetSavedMissionsStore(): void {
  state = EMPTY;
  listeners.forEach((listener) => listener());
}

export function useSavedMissions(address: string | null | undefined) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (!address) return;
    if (snapshot.address === address && snapshot.status !== "idle") return;
    void loadSavedMissions(address);
  }, [address, snapshot.address, snapshot.status]);

  const current = address && snapshot.address === address ? snapshot : EMPTY;

  const toggle = useCallback(
    (missionId: string) => {
      if (!address) return Promise.reject(new Error("Connect a wallet to save missions"));
      return toggleSavedMission(address, missionId);
    },
    [address],
  );

  const reload = useCallback(() => (address ? loadSavedMissions(address) : Promise.resolve()), [address]);

  return {
    status: current.status,
    items: current.items,
    error: current.error,
    isSaved: (missionId: string) => current.ids.has(missionId),
    isPending: (missionId: string) => current.pending.has(missionId),
    toggle,
    reload,
  };
}
