"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import type { SearchSection } from "./markdown";
import { createDocsSearch, type DocsSearchIndex } from "./search";

/** FE-093: client-side docs search over the build-time index. */
export function DocsSearch({ indexUrl = "/docs/search-index.json" }: { indexUrl?: string }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<DocsSearchIndex | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const loading = useRef(false);

  const ensureIndex = () => {
    if (loading.current || index) return;
    loading.current = true;
    setStatus("loading");
    fetch(indexUrl)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<SearchSection[]>;
      })
      .then((sections) => {
        setIndex(createDocsSearch(sections));
        setStatus("ready");
      })
      .catch(() => {
        loading.current = false;
        setStatus("error");
      });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo(() => (index && query.trim().length >= 2 ? index.search(query, 8) : []), [index, query]);
  const showPanel = open && query.trim().length >= 2;

  return (
    <div className="relative w-full">
      <label className="flex items-center gap-2 brutal-border bg-card px-3 py-2">
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">Search docs</span>
        <input
          type="search"
          value={query}
          placeholder="Search docs…"
          onFocus={() => {
            ensureIndex();
            setOpen(true);
          }}
          onChange={(event) => {
            ensureIndex();
            setQuery(event.target.value);
            setOpen(true);
          }}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </label>

      {showPanel && (
        <div id={listId} role="listbox" aria-label="Search results" className="absolute z-40 mt-2 max-h-96 w-full overflow-y-auto brutal-border brutal-shadow bg-card">
          {status === "loading" && <p className="p-3 text-sm text-muted-foreground">Loading search…</p>}
          {status === "error" && <p className="p-3 text-sm text-red-700">Search is unavailable right now.</p>}
          {status === "ready" && results.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">No results for “{query.trim()}”.</p>
          )}
          {results.map((result) => (
            <Link
              key={result.id}
              role="option"
              aria-selected={false}
              href={`/docs/${result.slug}${result.anchor ? `#${result.anchor}` : ""}`}
              onClick={() => setOpen(false)}
              className="block border-b border-foreground/20 p-3 last:border-0 hover:bg-foreground/5"
            >
              <span className="block text-xs font-bold uppercase text-muted-foreground">{result.pageTitle}</span>
              <span className="block text-sm font-semibold">{result.heading}</span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{result.text}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
