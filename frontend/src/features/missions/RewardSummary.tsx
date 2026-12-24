import { ShieldCheck } from "lucide-react";
import type { PublicMission } from "@/lib/missions-api";

export default function RewardSummary({ mission }: { mission: PublicMission }) {
  const remainingSlots = Math.max(
    0,
    mission.maxParticipants - mission.participantsCount,
  );

  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className="border-2 border-foreground p-3">
        <dt className="text-xs uppercase text-muted-foreground">Reward</dt>
        <dd className="mt-1 font-bold">
          {mission.rewardAmount} {mission.rewardToken}
        </dd>
      </div>
      <div className="border-2 border-foreground p-3">
        <dt className="text-xs uppercase text-muted-foreground">Remaining slots</dt>
        <dd className="mt-1 font-bold">
          {remainingSlots} / {mission.maxParticipants}
        </dd>
      </div>
      <div className="border-2 border-foreground p-3">
        <dt className="text-xs uppercase text-muted-foreground">Reports</dt>
        <dd className="mt-1 font-bold">{mission._count?.submissions ?? 0}</dd>
      </div>
      <div className="col-span-full flex items-center gap-2 border-2 border-foreground bg-brutal-lime/10 p-3 text-xs text-foreground">
        <ShieldCheck className="size-4 shrink-0" />
        Every submission requires a Proof-of-Test before it can be approved.
      </div>
    </dl>
  );
}
