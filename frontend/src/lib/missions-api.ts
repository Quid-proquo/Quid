import { getApiBaseUrl } from "@/lib/api-base";
import type { MissionWizardData } from "@/components/creator/missions/wizard/types";
import { toApiError } from "@/lib/api/errors";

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

/**
 * Issue #495: the wizard stores its full `MissionWizardData` under
 * `metadata.mission` (see MissionWizard.tsx). Pulled out here so the mission
 * detail page can render the test plan, eligibility and schedule it wrote.
 */
export function getMissionWizardData(mission: PublicMission): MissionWizardData | null {
  const metadata = mission.metadata;
  if (typeof metadata !== "object" || metadata === null) return null;
  const wizardData = (metadata as Record<string, unknown>).mission;
  if (typeof wizardData !== "object" || wizardData === null) return null;
  return wizardData as MissionWizardData;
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
