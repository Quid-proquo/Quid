'use client'
import { use } from "react";
import { useMissionData } from "@/app/hooks/useMissionData";
import CreatorMissionDetail from "@/features/creators/CreatorMissionDetail";


export default function MissionDetailPage({ params }: { params: Promise<{ missionId: string }> }) {
  const { missionId } = use(params);
  const {
    mission,
    submissions,
    loading,
    error,
    refetch,
    submissionTotalCount,
    submissionsHasNextPage,
    submissionsIsFetchingNextPage,
    submissionsIsFetchNextPageError,
    submissionsError,
    fetchNextSubmissionsPage,
  } = useMissionData(missionId);

  return (
    <CreatorMissionDetail
      mission={mission}
      missionId={missionId}
      isActive={mission?.status === 'active'}
      submissions={submissions}
      submissionTotalCount={submissionTotalCount}
      submissionsHasNextPage={submissionsHasNextPage}
      submissionsIsFetchingNextPage={submissionsIsFetchingNextPage}
      submissionsIsFetchNextPageError={submissionsIsFetchNextPageError}
      submissionsError={submissionsError}
      onLoadMoreSubmissions={fetchNextSubmissionsPage}
      loading={loading}
      error={error}
      onRetry={refetch}
    />
  );
}
