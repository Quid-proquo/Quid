"use client";

import { useEffect } from "react";
import Link from "next/link";
import { getApiErrorMessage } from "@/lib/errorMap";
import { reportError } from "@/lib/error-tracking";
import { isApiError } from "@/lib/api/errors";

export interface RecoveryLink {
  href: string;
  label: string;
}

export interface ErrorFallbackProps {
  error: Error & { digest?: string };
  reset: () => void;
  /** Which part of the app failed, used for the heading and error reports. */
  segment: "app" | "hunter" | "creator" | "missions";
  /** Extra way out, e.g. back to the mission board. */
  recovery?: RecoveryLink;
  /** Render as a full page (default) or inline inside a layout. */
  fullScreen?: boolean;
}

const SEGMENT_TITLES: Record<ErrorFallbackProps["segment"], string> = {
  app: "Something went wrong",
  hunter: "The hunter dashboard hit a problem",
  creator: "The creator dashboard hit a problem",
  missions: "We couldn’t load this mission",
};

/**
 * FE-091: shared error boundary UI. Shows a mapped message (never the raw
 * server text), offers recovery actions that fit the error, and reports the
 * error to tracking when it is enabled.
 */
export function ErrorFallback({ error, reset, segment, recovery, fullScreen = true }: ErrorFallbackProps) {
  const info = getApiErrorMessage(error);
  const needsReconnect = info.code === "UNAUTHORIZED" || info.code === "SESSION_EXPIRED";
  const reference = (isApiError(error) && error.requestId) || error.digest;

  useEffect(() => {
    reportError(error, { segment, code: info.code, digest: error.digest });
  }, [error, segment, info.code]);

  return (
    <div
      role="alert"
      className={
        fullScreen
          ? "flex min-h-screen items-center justify-center bg-background px-4 text-foreground"
          : "flex items-center justify-center px-4 py-16 text-foreground"
      }
    >
      <div className="mx-auto max-w-md text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/10">
          <svg className="h-8 w-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>

        <h2 className="mb-2 text-xl font-semibold sm:text-2xl">{SEGMENT_TITLES[segment]}</h2>
        <p className="mb-1 font-medium">{info.title}</p>
        <p className="mb-8 text-sm text-muted-foreground sm:text-base">{info.description}</p>

        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row sm:flex-wrap sm:gap-4">
          {needsReconnect ? (
            <Link
              href="/connect-wallet"
              className="inline-flex items-center justify-center rounded-lg bg-brutal-violet px-6 py-3 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-ring"
            >
              Reconnect wallet
            </Link>
          ) : (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center justify-center rounded-lg bg-brutal-violet px-6 py-3 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-ring"
            >
              Try again
            </button>
          )}
          {recovery && (
            <Link
              href={recovery.href}
              className="inline-flex items-center justify-center rounded-lg border-2 border-foreground bg-background px-6 py-3 text-sm font-medium hover:bg-foreground/5 focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {recovery.label}
            </Link>
          )}
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg border-2 border-foreground bg-background px-6 py-3 text-sm font-medium hover:bg-foreground/5 focus:outline-none focus:ring-2 focus:ring-ring"
          >
            Back to home
          </Link>
        </div>

        {reference && (
          <p className="mt-6 font-mono text-xs text-muted-foreground">
            Reference: <span data-testid="error-reference">{reference}</span>
          </p>
        )}
      </div>
    </div>
  );
}
