"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import MissionsHub from "@/components/creator/missions/MissionsHub";
import MissionWizard from "@/components/creator/missions/wizard/MissionWizard";
import PublishSuccess from "@/components/creator/missions/wizard/PublishSuccess";

interface PublishedMissionState {
  missionRecordId: string | null;
  missionId: string;
  txHash: string;
  warning?: string;
}

export default function CreateMissionPage() {
  const router = useRouter();
  const [publishedMission, setPublishedMission] =
    useState<PublishedMissionState | null>(null);

  if (publishedMission) {
    return <PublishSuccess {...publishedMission} />;
  }

  return (
    <>
      <div className="h-[calc(100vh-5rem)] overflow-y-auto px-5 py-4 sm:px-8 sm:py-6 lg:px-12">
        <MissionsHub />
      </div>

      <div className="fixed inset-0 z-50">
        <button
          type="button"
          aria-label="Close mission creator"
          onClick={() => router.push("/creator/missions")}
          className="absolute inset-0 bg-black/60 backdrop-blur-[1px]"
        />

        <div className="absolute inset-y-0 right-0 w-full border-l border-foreground/30 bg-background brutal-grid-bg shadow-2xl sm:w-[45%]">
          <MissionWizard onPublish={setPublishedMission} />
        </div>
      </div>
    </>
  );
}
