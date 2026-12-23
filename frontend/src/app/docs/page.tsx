import type { Metadata } from "next";
import Link from "next/link";
import { DOCS_PAGES, DOCS_SECTIONS } from "@/features/docs/manifest";

export const metadata: Metadata = {
  title: "Docs",
  description: "Guides for builders and hunters on Quid.",
};

export default function DocsIndexPage() {
  return (
    <main>
      <h1 className="text-3xl font-black uppercase">Quid docs</h1>
      <p className="mt-2 text-muted-foreground">Guides for teams running missions and for hunters testing them.</p>
      {DOCS_SECTIONS.map((section) => (
        <section key={section} className="mt-8">
          <h2 className="mb-3 text-lg font-black uppercase">{section}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {DOCS_PAGES.filter((page) => page.section === section).map((page) => (
              <li key={page.slug}>
                <Link href={`/docs/${page.slug}`} className="block h-full brutal-border brutal-shadow bg-card p-4 hover:bg-foreground/5">
                  <span className="block font-bold">{page.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{page.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
