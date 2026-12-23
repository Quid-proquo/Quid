import type { ReactNode } from "react";
import Link from "next/link";
import { DocsNav } from "@/features/docs/DocsNav";
import { DocsSearch } from "@/features/docs/DocsSearch";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b-[3px] border-foreground bg-card">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-3">
          <Link href="/docs" className="shrink-0 text-lg font-black uppercase">
            Quid docs
          </Link>
          <div className="flex-1">
            <DocsSearch />
          </div>
          <ThemeToggle variant="compact" />
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 md:grid-cols-[220px_1fr]">
        <aside className="md:sticky md:top-24 md:self-start">
          <details className="md:hidden brutal-border bg-card p-3">
            <summary className="cursor-pointer text-sm font-bold uppercase">Menu</summary>
            <div className="mt-3">
              <DocsNav />
            </div>
          </details>
          <div className="hidden md:block">
            <DocsNav />
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
