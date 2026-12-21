"use client";

import Link from "next/link";
import { Bookmark, RefreshCw } from "lucide-react";
import { useWallet } from "@/context/WalletProvider";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonList } from "@/components/ui/skeleton-list";
import { getApiErrorMessage } from "@/lib/errorMap";
import { SaveButton } from "@/features/missions/SaveButton";
import { useSavedMissions } from "@/features/missions/saved-missions-store";
import { formatDeadline } from "@/features/missions/deadline";
import { cn } from "@/lib/utils";

/** FE-042: the hunter's saved missions, with how long each has left. */
export default function SavedMissionsPage() {
  const { publicKey } = useWallet();
  const saved = useSavedMissions(publicKey);

  return (
    <div className="min-h-screen bg-background brutal-grid-bg px-5 py-8 text-foreground sm:px-8 lg:px-12">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-black uppercase">Saved missions</h1>
            <p className="text-sm text-muted-foreground">
              We send a reminder 24 hours before a saved mission closes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void saved.reload()}
            disabled={!publicKey || saved.status === "loading"}
            className="inline-flex items-center gap-2 brutal-border bg-card px-4 py-2 text-xs font-bold uppercase disabled:opacity-50"
          >
            <RefreshCw className={cn("size-4", saved.status === "loading" && "animate-spin")} aria-hidden="true" />
            Refresh
          </button>
        </div>

        {!publicKey ? (
          <EmptyState
            variant="card"
            icon={Bookmark}
            title="Connect your wallet"
            description="Connect a wallet to see the missions you saved."
            action={{ label: "Connect wallet", href: "/connect-wallet" }}
          />
        ) : saved.status === "loading" && saved.items.length === 0 ? (
          <div aria-busy="true" aria-label="Loading saved missions">
            <SkeletonList />
          </div>
        ) : saved.status === "error" ? (
          <div role="alert" className="brutal-border bg-card p-6">
            <p className="font-bold">{getApiErrorMessage(saved.error).title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{getApiErrorMessage(saved.error).description}</p>
            <button
              type="button"
              onClick={() => void saved.reload()}
              className="mt-4 brutal-border bg-primary px-4 py-2 text-xs font-bold uppercase text-primary-foreground"
            >
              Try again
            </button>
          </div>
        ) : saved.items.length === 0 ? (
          <EmptyState
            variant="card"
            icon={Bookmark}
            title="No saved missions yet"
            description="Tap Save on any mission to keep it here and get a reminder before it closes."
            action={{ label: "Browse missions", href: "/hunter/mission-board" }}
          />
        ) : (
          <ul className="space-y-4" aria-label="Saved missions">
            {saved.items.map((item) => {
              const deadline = formatDeadline(item.mission.deadline);
              return (
                <li
                  key={item.missionId}
                  className="flex flex-col gap-3 brutal-border brutal-shadow bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <Link href={`/missions/${encodeURIComponent(item.missionId)}`} className="block truncate text-lg font-bold hover:underline">
                      {item.mission.title}
                    </Link>
                    <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground/80">
                        {item.mission.rewardAmount} {item.mission.rewardToken}
                      </span>
                      <span className="uppercase">{item.mission.status}</span>
                      <span className={cn(deadline.urgent && "font-bold text-red-600")}>{deadline.label}</span>
                    </div>
                  </div>
                  <SaveButton missionId={item.missionId} missionTitle={item.mission.title} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
