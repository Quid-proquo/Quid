"use client";

import { ErrorFallback } from "@/components/errors/ErrorFallback";
import "./globals.css";

/**
 * FE-091: last-resort boundary for errors thrown by the root layout itself.
 * It replaces the layout, so it renders its own <html> and <body>.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="bg-background text-foreground antialiased">
        <ErrorFallback error={error} reset={reset} segment="app" />
      </body>
    </html>
  );
}
