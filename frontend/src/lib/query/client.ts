import { QueryClient } from "@tanstack/react-query";
import { HttpError } from "@/lib/api/endpoints";

/** Max retries for transient failures (network, 5xx). */
export const MAX_QUERY_RETRIES = 2;

/** Client errors (4xx) and expired sessions will not fix themselves: don't retry. */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_QUERY_RETRIES) return false;
  if (error instanceof HttpError && error.status >= 400 && error.status < 500) return false;
  if (error instanceof Error && error.name === "ApiSessionExpiredError") return false;
  return true;
}

/**
 * FE-085: shared defaults. Data is fresh for 30 s (no refetch storm when
 * navigating between pages), kept 5 min after the last observer unmounts,
 * and not refetched on window focus, which would re-prompt wallet auth.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: shouldRetryQuery,
      },
      mutations: { retry: false },
    },
  });
}
