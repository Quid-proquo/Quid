import type { ListMissionsParams, MissionSearchParams } from "@/lib/missions-api";

/**
 * FE-085: query key factories, one per domain. Always build keys through
 * these so invalidation can target a whole domain (`missionKeys.all`) or a
 * single entry (`missionKeys.detail(id)`).
 */
export const missionKeys = {
  all: ["missions"] as const,
  lists: () => [...missionKeys.all, "list"] as const,
  list: (params: ListMissionsParams = {}) => [...missionKeys.lists(), params] as const,
  search: (params: MissionSearchParams) => [...missionKeys.all, "search", params] as const,
  details: () => [...missionKeys.all, "detail"] as const,
  detail: (id: string) => [...missionKeys.details(), id] as const,
  mine: (address: string) => [...missionKeys.all, "mine", address] as const,
  submissionsRoot: () => [...missionKeys.all, "submissions"] as const,
  submissions: (id: string, address: string) => [...missionKeys.submissionsRoot(), id, address] as const,
};

export const hunterKeys = {
  all: ["hunter"] as const,
  submissions: (address: string, status?: string) =>
    [...hunterKeys.all, "submissions", address, status ?? "all"] as const,
  notifications: (address: string) => [...hunterKeys.all, "notifications", address] as const,
};
