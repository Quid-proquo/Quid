"use client";

import { useEffect } from "react";
import { initErrorTracking } from "@/lib/error-tracking";

/** FE-091: starts Sentry after hydration when NEXT_PUBLIC_SENTRY_DSN is set. */
export function ErrorTrackingInit() {
  useEffect(() => {
    void initErrorTracking();
  }, []);
  return null;
}
