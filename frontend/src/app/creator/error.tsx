"use client";

import { ErrorFallback } from "@/components/errors/ErrorFallback";

export default function CreatorError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorFallback
      error={error}
      reset={reset}
      segment="creator"
      recovery={{ href: "/creator", label: "Creator dashboard" }}
    />
  );
}
