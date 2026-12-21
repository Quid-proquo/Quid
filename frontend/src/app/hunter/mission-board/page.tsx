"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, BriefcaseBusiness, RefreshCw, Search, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonList } from "@/components/ui/skeleton-list";
import { CursorListControls } from "@/components/ui/CursorListControls";
import type { MissionApiStatus, PublicMission } from "@/lib/missions-api";
import { useMissionSearch } from "@/lib/query/missions";
import { useCursorScrollRestoration } from "@/hooks/useCursorList";
import { SaveButton } from "@/features/missions/SaveButton";
import {
  MissionFilters,
  type MissionFilterValues,
} from "@/features/missions/MissionFilters";

type BoardFilter = "all" | "open" | "completed";
type UrlFilterKey =
  | "q"
  | "category"
  | "token"
  | "minReward"
  | "maxReward"
  | "network"
  | "requiresProof"
  | "sort"
  | "status";

interface Mission {
  id: string;
  brand: string;
  title: string;
  category: string;
  reward: string;
  posted: string;
  icon: string;
  status: "open" | "completed";
}

const MISSION_ICONS = [
  "/dashboard/brand1.svg",
  "/dashboard/brand2.svg",
  "/dashboard/brand3.svg",
  "/dashboard/brand4.svg",
];

const VALID_SORTS: MissionFilterValues["sort"][] = [
  "relevance",
  "newest",
  "oldest",
  "reward",
];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

function getRelativeTime(value: string): string {
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (elapsedSeconds < 60) return "just now";
  if (elapsedSeconds < 3600) return `${Math.floor(elapsedSeconds / 60)}m ago`;
  if (elapsedSeconds < 86400) return `${Math.floor(elapsedSeconds / 3600)}h ago`;
  return `${Math.floor(elapsedSeconds / 86400)}d ago`;
}

function mapMission(mission: PublicMission, index: number): Mission {
  const metadata = asRecord(mission.metadata);
  const isOpen = mission.status === "OPEN" || mission.status === "STARTED";

  return {
    id: mission.id,
    brand:
      mission.owner?.displayName ||
      (mission.owner?.address ? shortAddress(mission.owner.address) : "Quid Creator"),
    title: mission.title,
    category: typeof metadata.category === "string" ? metadata.category : "Product Mission",
    reward: `${Number(mission.rewardAmount) || 0} ${mission.rewardToken}`,
    posted: `Posted ${getRelativeTime(mission.createdAt)}`,
    icon: MISSION_ICONS[index % MISSION_ICONS.length],
    status: isOpen ? "open" : "completed",
  };
}

function readStatus(value: string | null): MissionApiStatus | undefined {
  if (value === "OPEN" || value === "COMPLETED") return value;
  return undefined;
}

function readSort(
  value: string | null,
  query: string,
): MissionFilterValues["sort"] {
  if (VALID_SORTS.includes(value as MissionFilterValues["sort"])) {
    return value as MissionFilterValues["sort"];
  }
  return query ? "relevance" : "newest";
}

export default function MissionBoardPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const serializedSearch = searchParams.toString();
  const urlQuery = searchParams.get("q") ?? "";
  const [searchInputState, setSearchInputState] = useState({
    query: urlQuery,
    value: urlQuery,
  });
  const searchInput =
    searchInputState.query === urlQuery ? searchInputState.value : urlQuery;

  const updateQuery = useCallback(
    (updates: Partial<Record<UrlFilterKey, string | null>>) => {
      const next = new URLSearchParams(serializedSearch);
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") next.delete(key);
        else if (value !== undefined) next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, serializedSearch],
  );

  useEffect(() => {
    if (searchInput === urlQuery) return;
    const timeout = window.setTimeout(
      () => updateQuery({ q: searchInput.trim() || null }),
      300,
    );
    return () => window.clearTimeout(timeout);
  }, [searchInput, updateQuery, urlQuery]);

  const status = readStatus(searchParams.get("status"));
  const filters = useMemo<MissionFilterValues>(
    () => ({
      category: searchParams.get("category") ?? "",
      token: searchParams.get("token") ?? "",
      minReward: searchParams.get("minReward") ?? "",
      maxReward: searchParams.get("maxReward") ?? "",
      network: searchParams.get("network") ?? "",
      requiresProof: searchParams.get("requiresProof") === "true",
      sort: readSort(searchParams.get("sort"), urlQuery),
    }),
    [searchParams, urlQuery],
  );
  const boardFilter: BoardFilter =
    status === "OPEN" ? "open" : status === "COMPLETED" ? "completed" : "all";

  const missionParams = useMemo(
    () => ({
      q: urlQuery || undefined,
      category: filters.category || undefined,
      token: filters.token || undefined,
      minReward: filters.minReward || undefined,
      maxReward: filters.maxReward || undefined,
      network: filters.network || undefined,
      requiresProof: filters.requiresProof ? true : undefined,
      sort: filters.sort,
      status,
    }),
    [
      filters.category,
      filters.maxReward,
      filters.minReward,
      filters.network,
      filters.requiresProof,
      filters.sort,
      filters.token,
      status,
      urlQuery,
    ],
  );
  const missionsQuery = useMissionSearch(missionParams);
  const mappedMissions = useMemo(
    () => missionsQuery.items.map(mapMission),
    [missionsQuery.items],
  );
  useCursorScrollRestoration(
    "quid:scroll:hunter-mission-board",
    missionsQuery.isFetched,
  );

  const activeFilters = useMemo(() => {
    const entries: { key: UrlFilterKey; label: string }[] = [];
    if (urlQuery) entries.push({ key: "q", label: `Search: ${urlQuery}` });
    if (status) entries.push({ key: "status", label: `Status: ${status.toLowerCase()}` });
    if (filters.category) entries.push({ key: "category", label: `Category: ${filters.category}` });
    if (filters.token) entries.push({ key: "token", label: `Token: ${filters.token}` });
    if (filters.minReward) entries.push({ key: "minReward", label: `Min reward: ${filters.minReward}` });
    if (filters.maxReward) entries.push({ key: "maxReward", label: `Max reward: ${filters.maxReward}` });
    if (filters.network) entries.push({ key: "network", label: `Network: ${filters.network}` });
    if (filters.requiresProof) entries.push({ key: "requiresProof", label: "Requires proof" });
    if (searchParams.has("sort")) entries.push({ key: "sort", label: `Sort: ${filters.sort}` });
    return entries;
  }, [filters, searchParams, status, urlQuery]);

  const onFilterChange = (changes: Partial<MissionFilterValues>) => {
    const updates: Partial<Record<UrlFilterKey, string | null>> = {};
    for (const [key, value] of Object.entries(changes)) {
      updates[key as UrlFilterKey] =
        typeof value === "boolean" ? (value ? "true" : null) : value || null;
    }
    updateQuery(updates);
  };

  const clearFilters = () => {
    setSearchInputState({ query: urlQuery, value: "" });
    updateQuery({
      q: null,
      category: null,
      token: null,
      minReward: null,
      maxReward: null,
      network: null,
      requiresProof: null,
      sort: null,
      status: null,
    });
  };

  const handleRefresh = () => {
    void missionsQuery.refetch();
  };

  const errorMessage =
    missionsQuery.error instanceof Error
      ? missionsQuery.error.message
      : "Unable to load missions";

  return (
    <div className="min-h-screen bg-background brutal-grid-bg px-5 py-8 text-foreground sm:px-8 lg:px-12">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-foreground/70">
              Hunter Portal
            </p>
            <h1 className="mt-1 text-3xl font-black uppercase tracking-tight sm:text-4xl">
              Mission Board
            </h1>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              Search and filter Stellar missions, then share a link to your results.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex min-h-11 items-center gap-2 brutal-border brutal-shadow bg-card px-4 py-2 text-sm font-bold uppercase tracking-wide hover:bg-muted"
          >
            <RefreshCw className="size-4" />
            Refresh
          </button>
        </div>

        <div className="grid gap-6 md:grid-cols-[250px_minmax(0,1fr)]">
          <MissionFilters
            values={filters}
            onChange={onFilterChange}
            onClear={clearFilters}
            activeCount={activeFilters.length}
          />

          <main className="min-w-0">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  aria-label="Search missions"
                  placeholder="Search missions or creators..."
                  value={searchInput}
                  onChange={(event) =>
                    setSearchInputState({
                      query: urlQuery,
                      value: event.target.value,
                    })
                  }
                  className="min-h-11 w-full brutal-border bg-card py-2 pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="flex gap-2">
                {(["all", "open", "completed"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={boardFilter === tab}
                    onClick={() =>
                      updateQuery({
                        status:
                          tab === "open" ? "OPEN" : tab === "completed" ? "COMPLETED" : null,
                      })
                    }
                    className={`min-h-11 brutal-border px-3 text-xs font-bold uppercase tracking-wider transition-transform ${
                      boardFilter === tab
                        ? "bg-primary text-primary-foreground brutal-shadow"
                        : "bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {activeFilters.length > 0 && (
              <div className="mb-5 flex flex-wrap items-center gap-2" aria-label="Active filters">
                {activeFilters.map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => updateQuery({ [filter.key]: null })}
                    className="inline-flex min-h-9 items-center gap-1 brutal-border bg-card px-2.5 text-xs font-bold"
                    aria-label={`Remove ${filter.label} filter`}
                  >
                    {filter.label}
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-9 px-2 text-xs font-bold uppercase underline underline-offset-4"
                >
                  Clear all
                </button>
              </div>
            )}

            {missionsQuery.isPending ? (
              <SkeletonList count={4} variant="mission" />
            ) : missionsQuery.isError && mappedMissions.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-center">
                <AlertCircle className="mb-3 size-6 text-red-400" />
                <p className="text-sm text-red-300">{errorMessage}</p>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="mt-4 min-h-11 brutal-border bg-card px-4 text-sm font-bold uppercase hover:bg-muted"
                >
                  Try again
                </button>
              </div>
            ) : mappedMissions.length === 0 ? (
              <EmptyState
                title={activeFilters.length ? "No missions match these filters" : "No missions available"}
                description={
                  activeFilters.length
                    ? "Try loosening your filters or clearing them to see more missions."
                    : "There are currently no missions listed. Check back soon for new missions."
                }
                variant="card"
                action={
                  activeFilters.length
                    ? { label: "Clear filters", onClick: clearFilters }
                    : undefined
                }
              />
            ) : (
              <>
                <div className="space-y-4">
                  {mappedMissions.map((mission) => (
                    <article
                      key={mission.id}
                      className="grid gap-4 brutal-border brutal-shadow bg-card p-4 transition-transform hover:translate-x-[-1px] hover:translate-y-[-1px] sm:grid-cols-[80px_1fr_auto] sm:items-center"
                    >
                      <Image
                        src={mission.icon}
                        alt={mission.brand}
                        width={80}
                        height={80}
                        className="size-16 brutal-border object-cover sm:size-20"
                      />
                      <div className="min-w-0">
                        <h2 className="truncate text-xl font-bold">{mission.title}</h2>
                        <p className="text-sm text-muted-foreground">{mission.brand}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1 font-semibold text-foreground/80">
                            <BriefcaseBusiness className="size-3.5" />
                            {mission.category}
                          </span>
                          <span>{mission.posted}</span>
                          <span className="uppercase">{mission.status}</span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 sm:items-end">
                        <div className="flex items-center gap-2">
                          <span className="text-2xl font-black text-foreground">
                            {mission.reward}
                          </span>
                          <SaveButton missionId={mission.id} missionTitle={mission.title} compact />
                        </div>
                        <Link
                          href={`/missions/${encodeURIComponent(mission.id)}`}
                          className="inline-flex min-h-11 items-center justify-center brutal-border brutal-shadow bg-primary px-4 py-2 text-xs font-bold uppercase tracking-wider text-primary-foreground hover:opacity-95"
                        >
                          View Details
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
                <CursorListControls
                  hasNextPage={Boolean(missionsQuery.hasNextPage)}
                  isFetchingNextPage={missionsQuery.isFetchingNextPage}
                  isFetchNextPageError={missionsQuery.isFetchNextPageError}
                  error={missionsQuery.error}
                  fetchNextPage={missionsQuery.fetchNextPage}
                />
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
