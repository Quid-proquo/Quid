import { apiFetch, getSession, getStoredSession } from "@/lib/api/client";
import {
  fetchPublicMission,
  fetchPublicMissions,
  type ListMissionsParams,
  type PublicMission,
} from "@/lib/missions-api";
import { HttpError } from "@/lib/api/http-error";

export { HttpError };

/**
 * FE-085: typed API client — one function per endpoint, each with its
 * response type. Query hooks (`lib/query/*`) call these; pages never call
 * `fetch` themselves.
 *
 * The backend's OpenAPI document (BE-131, `GET /api/docs.json`) lists routes
 * but carries no schemas yet, so the types below are written by hand against
 * the Nest controllers. Swap them for generated types once the spec has
 * schemas; call sites will not change.
 */

export type MissionApiStatus = PublicMission["status"];
export type SubmissionApiStatus = "PENDING" | "APPROVED" | "REJECTED" | "PAID";

export interface MissionDetailDto {
  id: string;
  title: string;
  aiSummary: string;
  rewardAmount: string;
  rewardToken?: string;
  maxParticipants: number;
  status: MissionApiStatus;
  onChainId: string | null;
  ownerAddress: string;
  metadata: unknown;
}

export interface MyMissionDto {
  id: string;
  title: string;
  status: MissionApiStatus;
  metadata: unknown;
  rewardToken: string;
  rewardAmount: string;
  maxParticipants: number;
  onChainId?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { submissions?: number };
}

export interface MissionSubmissionDto {
  id: string;
  hunterAddress: string;
  textPayload: string | null;
  ipfsCid: string;
  status: SubmissionApiStatus;
  createdAt: string;
  updatedAt: string;
  hunter?: { address: string; displayName: string | null };
}

async function readJson<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) throw new HttpError(response.status, `Unable to load ${what} (${response.status})`);
  return (await response.json()) as T;
}

/** Authenticated GET; signs in lazily the first time, like creatorApiFetch. */
async function authedGet<T>(path: string, address: string, what: string): Promise<T> {
  if (!getStoredSession(address)) await getSession(address);
  return readJson<T>(await apiFetch(path, { address }), what);
}

const enc = encodeURIComponent;

export const api = {
  missions: {
    list(params: ListMissionsParams = {}): Promise<PublicMission[]> {
      return fetchPublicMissions(params);
    },
    async get(id: string): Promise<MissionDetailDto | null> {
      return (await fetchPublicMission(id)) as MissionDetailDto | null;
    },
    mine(address: string): Promise<MyMissionDto[]> {
      return authedGet<MyMissionDto[]>("/missions/me", address, "your missions");
    },
    submissions(id: string, address: string): Promise<MissionSubmissionDto[]> {
      return authedGet<MissionSubmissionDto[]>(`/missions/${enc(id)}/submissions`, address, "submissions");
    },
  },
  hunter: {
    /**
     * Uses the stored session only (no lazy sign-in): the page asks the hunter
     * to re-authenticate explicitly when it has expired.
     */
    async mySubmissions<T>(address: string): Promise<T[]> {
      return readJson<T[]>(await apiFetch("/hunter/my-submissions", { address }), "submissions");
    },
  },
};
