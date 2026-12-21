"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { creatorApiFetch } from "@/lib/creator-api";
import { ensureOk } from "@/lib/api/errors";
import { createEscrowReaders } from "@/lib/escrow-reads";
import {
  loadEscrowOverview,
  type CreatorMissionRef,
  type EscrowOverviewData,
  type EscrowReaders,
} from "./creator-escrow";

interface MissionMe {
  id: string;
  title: string;
  status: string;
  onChainId: string | null;
  createdAt: string;
  _count?: { submissions?: number };
}

interface SubmissionRow {
  status: string;
}

/** Load the creator's missions plus pending-review counts from the backend. */
export async function fetchCreatorMissionRefs(address: string): Promise<CreatorMissionRef[]> {
  const missions = (await (await ensureOk(await creatorApiFetch("/missions/me", address))).json()) as MissionMe[];
  return Promise.all(
    missions.map(async (mission) => {
      let pendingSubmissions = 0;
      const open = ["OPEN", "STARTED", "PAUSED"].includes(mission.status);
      if (open && (mission._count?.submissions ?? 0) > 0) {
        try {
          const subs = (await (
            await ensureOk(await creatorApiFetch(`/missions/${encodeURIComponent(mission.id)}/submissions`, address))
          ).json()) as SubmissionRow[];
          pendingSubmissions = subs.filter((s) => s.status === "PENDING").length;
        } catch {
          pendingSubmissions = 0;
        }
      }
      return {
        id: mission.id,
        title: mission.title,
        onChainId: mission.onChainId,
        createdAt: mission.createdAt,
        pendingSubmissions,
      };
    }),
  );
}

export interface UseCreatorEscrowOptions {
  fetchRefs?: (address: string) => Promise<CreatorMissionRef[]>;
  readers?: (address: string) => EscrowReaders;
}

/** FE-078: data hook for the creator wallet's escrow overview. */
export function useCreatorEscrow(address: string | null | undefined, options: UseCreatorEscrowOptions = {}) {
  const fetchRefs = options.fetchRefs ?? fetchCreatorMissionRefs;
  const makeReaders = options.readers ?? createEscrowReaders;
  const [data, setData] = useState<EscrowOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!address) return;
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const refs = await fetchRefs(address);
      const overview = await loadEscrowOverview(refs, makeReaders(address));
      if (id === request.current) setData(overview);
    } catch (err) {
      if (id === request.current) setError(err);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [address, fetchRefs, makeReaders]);

  useEffect(() => {
    // Deferred so the first state updates happen outside the effect body.
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return { data, loading, error, reload: load };
}
