import { creatorApiFetch } from "@/lib/creator-api";
import { ensureOk } from "@/lib/api/errors";

/** FE-042: client for the authenticated `/saved-missions` endpoints. */

export interface SavedMission {
  missionId: string;
  savedAt: string;
  mission: {
    id: string;
    title: string;
    status: string;
    rewardAmount: string;
    rewardToken: string;
    /** ISO date, or null when the mission has no deadline. */
    deadline: string | null;
  };
}

const path = (missionId: string) => `/saved-missions/${encodeURIComponent(missionId)}`;

export async function listSavedMissions(address: string): Promise<SavedMission[]> {
  const response = await ensureOk(await creatorApiFetch("/saved-missions", address));
  return (await response.json()) as SavedMission[];
}

export async function saveMission(address: string, missionId: string): Promise<void> {
  await ensureOk(await creatorApiFetch(path(missionId), address, { method: "PUT" }));
}

export async function unsaveMission(address: string, missionId: string): Promise<void> {
  await ensureOk(await creatorApiFetch(path(missionId), address, { method: "DELETE" }));
}
