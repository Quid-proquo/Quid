"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { DOCS_PAGES, DOCS_SECTIONS } from "./manifest";

/** FE-093: docs sidebar, grouped by guide. */
export function DocsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Docs" className="space-y-6 text-sm">
      {DOCS_SECTIONS.map((section) => (
        <div key={section}>
          <p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">{section}</p>
          <ul className="space-y-1">
            {DOCS_PAGES.filter((page) => page.section === section).map((page) => {
              const href = `/docs/${page.slug}`;
              const active = pathname === href;
              return (
                <li key={page.slug}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "block border-l-4 px-3 py-1.5",
                      active ? "border-foreground bg-foreground/5 font-bold" : "border-transparent hover:border-foreground/40",
                    )}
                  >
                    {page.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
