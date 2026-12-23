"use client";

import { ErrorFallback } from "@/components/errors/ErrorFallback";

export default function MissionsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorFallback
      error={error}
      reset={reset}
      segment="missions"
      recovery={{ href: "/missions", label: "All missions" }}
    />
  );
}
