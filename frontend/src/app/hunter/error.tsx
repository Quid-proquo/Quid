"use client";

import { ErrorFallback } from "@/components/errors/ErrorFallback";

export default function HunterError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorFallback
      error={error}
      reset={reset}
      segment="hunter"
      recovery={{ href: "/hunter/mission-board", label: "Mission board" }}
    />
  );
}
