"use client";

import {
  useInfiniteQuery,
  type QueryKey,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { CursorPage } from "@/lib/cursor-pagination";

interface UseCursorListOptions<T> {
  queryKey: QueryKey;
  fetchPage: (
    cursor: string | null,
    signal: AbortSignal,
  ) => Promise<CursorPage<T>>;
  enabled?: boolean;
}

export function useCursorList<T>({
  queryKey,
  fetchPage,
  enabled = true,
}: UseCursorListOptions<T>) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const totalCount = query.data?.pages[0]?.totalCount ?? items.length;

  return { ...query, items, totalCount };
}

export function useCursorScrollRestoration(key: string, ready: boolean): void {
  const restoredKey = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || restoredKey.current === key) return;
    restoredKey.current = key;

    try {
      const saved = window.sessionStorage.getItem(key);
      if (saved === null) return;
      const position = Number(saved);
      if (Number.isFinite(position) && position >= 0) {
        window.requestAnimationFrame(() => window.scrollTo(0, position));
      }
    } catch {
      // Scroll restoration is an enhancement; blocked storage must not break the list.
    }
  }, [key, ready]);

  useEffect(() => {
    const save = () => {
      try {
        window.sessionStorage.setItem(key, String(window.scrollY));
      } catch {
        // Storage can be disabled or full.
      }
    };

    window.addEventListener("scroll", save, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      save();
      window.removeEventListener("scroll", save);
      window.removeEventListener("pagehide", save);
    };
  }, [key]);
}
