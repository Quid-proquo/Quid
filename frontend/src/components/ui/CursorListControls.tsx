"use client";

import { useEffect, useRef } from "react";

interface CursorListControlsProps {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  error?: unknown;
  fetchNextPage: () => Promise<unknown>;
}

export function CursorListControls({
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  error,
  fetchNextPage,
}: CursorListControlsProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (
      !sentinel ||
      !hasNextPage ||
      isFetchingNextPage ||
      isFetchNextPageError
    ) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  ]);

  if (!hasNextPage && !isFetchNextPageError) return null;

  const message =
    error instanceof Error ? error.message : "Unable to load more results.";

  return (
    <div className="mt-6 flex flex-col items-center gap-3">
      <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
      {isFetchNextPageError ? (
        <div role="alert" className="text-center text-sm text-red-300">
          <p>{message}</p>
          <button
            type="button"
            onClick={() => void fetchNextPage()}
            disabled={isFetchingNextPage}
            className="mt-2 min-h-11 brutal-border bg-card px-4 text-xs font-bold uppercase text-foreground disabled:opacity-50"
          >
            Retry loading
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          aria-busy={isFetchingNextPage}
          className="min-h-11 brutal-border brutal-shadow bg-card px-5 text-xs font-bold uppercase tracking-wide text-foreground disabled:opacity-50"
        >
          {isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      )}
    </div>
  );
}
