import { getApiBaseUrl } from "@/lib/api-base";
import { toApiError } from "@/lib/api/errors";
import { parseCursorPage, type CursorPage } from "@/lib/cursor-pagination";

/**
 * Issue #326: public (unauthenticated) `GET /missions` list client, shared by
 * the hunter mission board and the `/missions` route.
 */

export type MissionApiStatus = "OPEN" | "STARTED" | "PAUSED" | "COMPLETED" | "CANCELLED";

export interface PublicMission {
  id: string;
  title: string;
  metadata: unknown;
  rewardToken: string;
  rewardAmount: string;
  maxParticipants: number;
  participantsCount: number;
  status: MissionApiStatus;
  aiSummary: string;
  onChainId: string | null;
  createdAt: string;
  updatedAt: string;
  owner?: { address: string; displayName: string | null };
  _count?: { submissions?: number };
}

export interface ListMissionsParams {
  status?: MissionApiStatus;
  sort?: "newest" | "oldest";
  limit?: number;
}

export interface MissionSearchParams {
  q?: string;
  category?: string;
  token?: string;
  minReward?: string;
  maxReward?: string;
  status?: MissionApiStatus;
  network?: string;
  requiresProof?: boolean;
  sort?: "relevance" | "newest" | "oldest" | "reward";
  limit?: number;
}

export type MissionVisibility = "public" | "unlisted" | "private";

export function getMissionVisibility(mission: PublicMission): MissionVisibility {
  const metadata = mission.metadata;
  const visibility =
    typeof metadata === "object" && metadata !== null
      ? (metadata as Record<string, unknown>).visibility
      : undefined;

  if (visibility === "private" || visibility === "unlisted") return visibility;
  return "public";
}

export function isIndexableMission(mission: PublicMission): boolean {
  if (getMissionVisibility(mission) !== "public") return false;
  return ["OPEN", "STARTED", "COMPLETED"].includes(mission.status);
}

export async function fetchPublicMission(id: string): Promise<PublicMission | null> {
  const response = await fetch(
    `${getApiBaseUrl()}/missions/${encodeURIComponent(id)}`
  );
  if (response.status === 404) return null;
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as PublicMission;
}

export async function fetchPublicMissions(
  params: ListMissionsParams = {},
): Promise<PublicMission[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.sort) query.set("sort", params.sort);
  if (params.limit) query.set("limit", String(params.limit));

  const qs = query.toString();
  const response = await fetch(`${getApiBaseUrl()}/missions${qs ? `?${qs}` : ""}`);

  if (!response.ok) {
    throw await toApiError(response);
  }

  return (await response.json()) as PublicMission[];
}

export async function fetchPublicMissionPage(
  params: MissionSearchParams,
  cursor: string | null,
  signal: AbortSignal,
): Promise<CursorPage<PublicMission>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  if (cursor) query.set("cursor", cursor);

  const response = await fetch(
    `${getApiBaseUrl()}/missions/search?${query.toString()}`,
    { signal },
  );
  if (!response.ok) throw await toApiError(response);
  return parseCursorPage<PublicMission>(await response.json());
}
