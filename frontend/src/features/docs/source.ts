import { readFile } from "node:fs/promises";
import path from "node:path";
import { DOCS_PAGES, getDocsPage } from "./manifest";
import { extractHeadings, sectionsForSearch, type DocHeading, type SearchSection } from "./markdown";

/** FE-093: build-time access to the MDX sources (server only). */
const DOCS_DIR = path.join(process.cwd(), "content", "docs");

export async function readDocSource(slug: string): Promise<string> {
  if (!getDocsPage(slug)) throw new Error(`Unknown docs page: ${slug}`);
  return readFile(path.join(DOCS_DIR, `${slug}.mdx`), "utf8");
}

export async function getTableOfContents(slug: string): Promise<DocHeading[]> {
  return extractHeadings(await readDocSource(slug));
}

export async function buildSearchIndex(): Promise<SearchSection[]> {
  const all = await Promise.all(
    DOCS_PAGES.map(async (page) => sectionsForSearch(page.slug, page.title, await readDocSource(page.slug))),
  );
  return all.flat();
}
