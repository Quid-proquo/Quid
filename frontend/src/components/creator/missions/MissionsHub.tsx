"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import MissionRow from "./MissionRow";
import EmptyActiveMissions from "./EmptyActiveMissions";
import type { MissionRowData, MissionTabKey } from "./types";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonList } from "@/components/ui/skeleton-list";
import { useWallet } from "@/context/WalletProvider";
import { useMyMissions } from "@/lib/query/missions";

type MissionStatus = "OPEN" | "STARTED" | "PAUSED" | "COMPLETED" | "CANCELLED";

interface MissionResponse {
  id: string;
  title: string;
  status: MissionStatus;
  metadata: unknown;
  rewardAmount: string;
  maxParticipants: number;
  updatedAt: string;
  _count?: { submissions?: number };
}

const TABS: { key: MissionTabKey; label: string }[] = [
  { key: "active", label: "Active Missions" },
  { key: "drafted", label: "Drafted" },
  { key: "completed", label: "Completed" },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getRelativeTime(value: string): string {
  const elapsedSeconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 1000),
  );

  if (elapsedSeconds < 60) return "just now";
  if (elapsedSeconds < 3600) return `${Math.floor(elapsedSeconds / 60)}m ago`;
  if (elapsedSeconds < 86400) {
    return `${Math.floor(elapsedSeconds / 3600)}h ago`;
  }
  return `${Math.floor(elapsedSeconds / 86400)}d ago`;
}

function missionTab(status: MissionStatus): MissionTabKey {
  if (status === "PAUSED") return "drafted";
  if (status === "COMPLETED" || status === "CANCELLED") return "completed";
  return "active";
}

function mapMissionToRow(mission: MissionResponse): MissionRowData {
  const tab = missionTab(mission.status);
  const metadata = asRecord(mission.metadata);
  const perWinner = asNumber(mission.rewardAmount) ?? 0;
  const configuredPool = asNumber(metadata.pool);

  return {
    id: mission.id,
    title: mission.title,
    tagLabel:
      mission.status === "CANCELLED"
        ? "Cancelled"
        : tab === "drafted"
          ? "Draft"
          : tab === "completed"
            ? "Completed"
            : mission.status === "STARTED"
              ? "Reviewing submissions"
              : "Active",
    tagVariant:
      tab === "drafted" ? "draft" : tab === "completed" ? "completed" : "active",
    category:
      typeof metadata.category === "string" ? metadata.category : "General",
    pool: configuredPool ?? perWinner * mission.maxParticipants,
    perWinner,
    responses: mission._count?.submissions ?? 0,
    meta:
      tab === "completed"
        ? `${mission.status === "CANCELLED" ? "Cancelled" : "Completed"} ${new Date(
            mission.updatedAt,
          ).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          })}`
        : `${tab === "drafted" ? "Last edited" : "Updated"} ${getRelativeTime(
            mission.updatedAt,
          )}`,
    tab,
  };
}

export default function MissionsHub() {
  const { connected, publicKey, connect } = useWallet();
  const [activeTab, setActiveTab] = useState<MissionTabKey>("active");
  // FE-085: cached `/missions/me`, shared with the creator dashboard.
  const missionsQuery = useMyMissions(publicKey);
  const missions = useMemo<MissionRowData[]>(
    () => ((missionsQuery.data ?? []) as MissionResponse[]).map(mapMissionToRow),
    [missionsQuery.data],
  );
  const loading = Boolean(publicKey) && missionsQuery.isFetching;
  const error = missionsQuery.error
    ? missionsQuery.error instanceof Error
      ? missionsQuery.error.message
      : "Unable to load your missions"
    : null;
  const loadMissions = () => missionsQuery.refetch();

  const counts = useMemo<Record<MissionTabKey, number>>(
    () => ({
      active: missions.filter((mission) => mission.tab === "active").length,
      drafted: missions.filter((mission) => mission.tab === "drafted").length,
      completed: missions.filter((mission) => mission.tab === "completed").length,
    }),
    [missions],
  );

  const visibleMissions = missions.filter((mission) => mission.tab === activeTab);

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Missions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create, manage and review your participation campaigns.
          </p>
        </div>
        <Link
          href="/creator/missions/new"
          className="inline-flex shrink-0 items-center justify-center  bg-brutal-violet px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-brutal-violet"
        >
          + Add new Mission
        </Link>
      </div>

      <div
        className="flex gap-6 border-b border-foreground/30 text-sm font-medium text-muted-foreground"
        role="tablist"
        aria-label="Mission status"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`relative flex items-center gap-1.5 pb-3 transition-colors hover:text-foreground ${
                isActive ? "text-foreground" : ""
              }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs ${
                  isActive
                    ? "bg-brutal-violet/20 text-foreground"
                    : "bg-white/5 text-muted-foreground"
                }`}
              >
                {counts[tab.key]}
              </span>
              {isActive ? (
                <span className="absolute inset-x-0 bottom-[-1px] h-0.5 bg-brutal-violet" />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="pt-6">
        {!connected || !publicKey ? (
          <EmptyState
            title="Wallet Not Connected"
            description="Connect your wallet to load and manage your missions."
            action={{
              label: "Connect wallet",
              onClick: () => void connect(),
            }}
          />
        ) : loading ? (
          <SkeletonList count={3} variant="mission" />
        ) : error ? (
          <div className="flex flex-col items-center py-12 text-center">
            <AlertCircle className="mb-3 size-6 text-red-400" />
            <p className="text-sm text-red-300">{error}</p>
            <button
              type="button"
              onClick={() => void loadMissions()}
              className="mt-4 rounded-md border border-white/15 px-3 py-1.5 text-sm text-foreground hover:bg-white/5"
            >
              Try again
            </button>
          </div>
        ) : visibleMissions.length === 0 ? (
          activeTab === "active" ? (
            <EmptyActiveMissions />
          ) : (
            <EmptyState
              title={`No ${activeTab} missions`}
              description={`You don't have any ${activeTab} missions right now.`}
              variant="compact"
            />
          )
        ) : (
          <div className="divide-y divide-white/5">
            {visibleMissions.map((mission) => (
              <MissionRow key={mission.id} mission={mission} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
