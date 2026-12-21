'use client';
import { useCallback, useEffect, useMemo } from "react";
import { useWallet } from "@/context/WalletProvider";
import { ApiSessionExpiredError } from "@/lib/creator-api";
import type { MissionDetailDto, MissionSubmissionDto } from "@/lib/api/endpoints";
import { useMissionDetail, useMissionSubmissions } from "@/lib/query/missions";

/**
 * Issue #325: real data for a single creator mission, replacing the
 * hardcoded placeholder this hook used to return.
 *
 * `GET /missions/:id` is public (no owner check), so the mission itself loads
 * regardless of wallet state. `GET /missions/:id/submissions` is owner-gated
 * on the backend (JwtAuthGuard + an ownerAddress check in MissionsService),
 * so submissions only load once a wallet is connected, and silently come
 * back empty for a non-owner rather than surfacing a 403 as a page error.
 */

export type SubmissionStatus = "pending" | "approved" | "rejected";
/** Issue #322: `paused` blocks new submissions without touching escrow. */
export type MissionStatus = "active" | "paused" | "completed" | "cancelled" | "draft";

export type Mission = {
  id: string;
  title: string;
  description: string;
  reward: number;
  slots: number;
  deadline?: Date;
  status: MissionStatus;
  /**
   * On-chain mission id on `quid-store` (u64) used for `payout_participant`.
   * Kept separate from the off-chain `id`, which is a UUID. Undefined until
   * the mission has been published on-chain (`Mission.onChainId`).
   */
  missionId?: number;
  /** Stellar address of the founder — the only account allowed to pay out. */
  ownerAddress?: string;
};

export type Submission = {
  id: string;
  ipfsCid: string;
  user: string;
  content: string;
  status: SubmissionStatus;
  date: Date;
  /** Stellar address of the hunter, required to pay this submission. */
  hunterAddress?: string;
  /** FE-059: raw text payload (structured v1 report JSON or legacy text). */
  payload?: string | null;
};

type MissionApiStatus = "OPEN" | "STARTED" | "PAUSED" | "COMPLETED" | "CANCELLED";

type MissionDetailResponse = MissionDetailDto;
type SubmissionApiResponse = MissionSubmissionDto;

function apiStatusToMissionStatus(status: MissionApiStatus): MissionStatus {
  switch (status) {
    case "PAUSED":
      return "draft";
    case "COMPLETED":
      return "completed";
    case "CANCELLED":
      return "cancelled";
    default:
      return "active";
  }
}

function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

function mapSubmission(sub: SubmissionApiResponse): Submission {
  return {
    id: sub.id,
    ipfsCid: sub.ipfsCid,
    user: sub.hunter?.displayName || (sub.hunter?.address ?? shortAddress(sub.hunterAddress)),
    content: sub.textPayload || `IPFS: ${sub.ipfsCid}`,
    status: sub.status.toLowerCase() as SubmissionStatus,
    date: new Date(sub.createdAt),
    hunterAddress: sub.hunterAddress,
    payload: sub.textPayload,
  };
}

function mapMission(mission: MissionDetailResponse): Mission {
  const metadata =
    mission.metadata && typeof mission.metadata === "object"
      ? (mission.metadata as Record<string, unknown>)
      : {};
  const deadlineRaw = typeof metadata.deadline === "string" ? metadata.deadline : undefined;

  return {
    id: mission.id,
    title: mission.title,
    description: mission.aiSummary,
    reward: Number(mission.rewardAmount) || 0,
    slots: mission.maxParticipants,
    deadline: deadlineRaw ? new Date(deadlineRaw) : undefined,
    status: apiStatusToMissionStatus(mission.status),
    missionId: mission.onChainId ? Number(mission.onChainId) : undefined,
    ownerAddress: mission.ownerAddress,
  };
}

const NO_SUBMISSIONS: Submission[] = [];

/**
 * FE-085: built on TanStack Query. The mission and its submissions are two
 * cached queries (`missionKeys.detail` / `missionKeys.submissions`), so
 * approving or rejecting can invalidate just the submissions.
 */
export function useMissionData(missionId: string) {
  const { publicKey } = useWallet();
  const missionQuery = useMissionDetail(missionId || undefined);
  const submissionsQuery = useMissionSubmissions(missionId || undefined, publicKey);

  const mission = useMemo(
    () => (missionQuery.data ? mapMission(missionQuery.data) : null),
    [missionQuery.data],
  );

  // Submissions are owner-gated: a 403 or expired session just means
  // "nothing to show", never a page-level error.
  const submissions = useMemo(() => {
    if (!publicKey || !submissionsQuery.data) return NO_SUBMISSIONS;
    return submissionsQuery.items.map(mapSubmission);
  }, [publicKey, submissionsQuery.data, submissionsQuery.items]);

  const submissionsError = submissionsQuery.error;
  useEffect(() => {
    if (submissionsError && !(submissionsError instanceof ApiSessionExpiredError)) {
      console.warn("[Quid] Failed to load mission submissions:", submissionsError);
    }
  }, [submissionsError]);

  let error: string | null = null;
  if (missionQuery.error) {
    error = missionQuery.error instanceof Error ? missionQuery.error.message : "Unable to load this mission";
  } else if (missionQuery.isSuccess && missionQuery.data === null) {
    error = "Unable to load mission (404)";
  }

  const { refetch: refetchMission } = missionQuery;
  const { refetch: refetchSubmissions } = submissionsQuery;
  const refetch = useCallback(async () => {
    await Promise.all([refetchMission(), publicKey ? refetchSubmissions() : Promise.resolve()]);
  }, [refetchMission, refetchSubmissions, publicKey]);

  return {
    mission: error ? null : mission,
    submissions: error ? NO_SUBMISSIONS : submissions,
    loading:
      Boolean(missionId) &&
      (missionQuery.isPending || (Boolean(publicKey) && submissionsQuery.isPending)),
    error,
    refetch,
    submissionTotalCount: submissionsQuery.totalCount,
    submissionsHasNextPage: Boolean(submissionsQuery.hasNextPage),
    submissionsIsFetchingNextPage: submissionsQuery.isFetchingNextPage,
    submissionsIsFetchNextPageError: submissionsQuery.isFetchNextPageError,
    submissionsError: submissionsQuery.error,
    fetchNextSubmissionsPage: submissionsQuery.fetchNextPage,
  };
}
