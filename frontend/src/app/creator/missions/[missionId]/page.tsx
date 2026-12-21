'use client'
import { use } from "react";
import { useMissionData } from "@/app/hooks/useMissionData";
import CreatorMissionDetail from "@/features/creators/CreatorMissionDetail";


export default function MissionDetailPage({ params }: { params: Promise<{ missionId: string }> }) {
  const { missionId } = use(params);
  const { mission, submissions, loading, error, refetch } = useMissionData(missionId);

  return (
    <CreatorMissionDetail
      mission={mission}
      missionId={missionId}
      isActive={mission?.status === 'active'}
      submissions={submissions}
      loading={loading}
      error={error}
      onRetry={refetch}
    />
  );
}
