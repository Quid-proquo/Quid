"use client";

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, type HunterSubmissionFilter } from "@/lib/api/endpoints";
import {
  fetchPublicMissionPage,
  type ListMissionsParams,
  type MissionSearchParams,
} from "@/lib/missions-api";
import { useCursorList } from "@/hooks/useCursorList";
import { hunterKeys, missionKeys } from "./keys";

/** FE-085: server-data hooks for missions and submissions. */

export function usePublicMissions(params: ListMissionsParams = {}) {
  return useQuery({
    queryKey: missionKeys.list(params),
    queryFn: () => api.missions.list(params),
  });
}

export function useMissionSearch(params: MissionSearchParams) {
  return useCursorList({
    queryKey: missionKeys.search(params),
    fetchPage: (cursor, signal) =>
      fetchPublicMissionPage({ ...params, limit: 20 }, cursor, signal),
  });
}

export function useMissionDetail(id: string | undefined) {
  return useQuery({
    queryKey: missionKeys.detail(id ?? ""),
    queryFn: () => api.missions.get(id as string),
    enabled: Boolean(id),
  });
}

export function useMyMissions(address: string | undefined) {
  return useQuery({
    queryKey: missionKeys.mine(address ?? ""),
    queryFn: () => api.missions.mine(address as string),
    enabled: Boolean(address),
  });
}

export function useMissionSubmissions(id: string | undefined, address: string | undefined) {
  return useCursorList({
    queryKey: missionKeys.submissions(id ?? "", address ?? ""),
    fetchPage: (cursor, signal) =>
      api.missions.submissions(id as string, address as string, cursor, signal),
    enabled: Boolean(id && address),
  });
}

export function useHunterSubmissions<T>(
  address: string | undefined,
  status?: HunterSubmissionFilter,
) {
  return useCursorList({
    queryKey: hunterKeys.submissions(address ?? "", status),
    fetchPage: (cursor, signal) =>
      api.hunter.mySubmissions<T>(address as string, cursor, signal, status),
    enabled: Boolean(address),
  });
}

export interface UserNotification {
  id: string;
  type: string;
  subject: string;
  body: string;
  createdAt: string;
  missionId: string | null;
}

export function useNotifications(address: string | undefined) {
  return useCursorList<UserNotification>({
    queryKey: hunterKeys.notifications(address ?? ""),
    fetchPage: (cursor, signal) =>
      api.notifications.mine<UserNotification>(address as string, cursor, signal),
    enabled: Boolean(address),
  });
}

/** After a creator approves (pays) or rejects a submission. */
export function invalidateAfterReview(client: QueryClient, missionId: string): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: [...missionKeys.submissionsRoot(), missionId] }),
    client.invalidateQueries({ queryKey: missionKeys.detail(missionId) }),
    client.invalidateQueries({ queryKey: [...missionKeys.all, "mine"] }),
  ]).then(() => undefined);
}

/** After a hunter submits feedback. */
export function invalidateAfterSubmit(client: QueryClient, missionId?: string): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: hunterKeys.all }),
    client.invalidateQueries({ queryKey: missionKeys.lists() }),
    missionId ? client.invalidateQueries({ queryKey: missionKeys.detail(missionId) }) : Promise.resolve(),
  ]).then(() => undefined);
}

/** After pause/cancel/publish changes a mission. */
export function invalidateMission(client: QueryClient, missionId?: string): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: missionKeys.lists() }),
    client.invalidateQueries({ queryKey: [...missionKeys.all, "mine"] }),
    missionId ? client.invalidateQueries({ queryKey: missionKeys.detail(missionId) }) : Promise.resolve(),
  ]).then(() => undefined);
}

export { useQueryClient };
