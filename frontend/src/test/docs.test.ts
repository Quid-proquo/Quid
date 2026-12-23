import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DOCS_PAGES } from "@/features/docs/manifest";
import { extractHeadings, plainText, sectionsForSearch, slugify } from "@/features/docs/markdown";
import { createDocsSearch } from "@/features/docs/search";

const DOCS_DIR = resolve(process.cwd(), "content/docs");
const source = (slug: string) => readFileSync(resolve(DOCS_DIR, `${slug}.mdx`), "utf8");

describe("FE-093 docs content", () => {
  it("has at least 10 pages, each with a source file and a title heading", () => {
    expect(DOCS_PAGES.length).toBeGreaterThanOrEqual(10);
    for (const page of DOCS_PAGES) {
      const file = resolve(DOCS_DIR, `${page.slug}.mdx`);
      expect(existsSync(file), page.slug).toBe(true);
      expect(source(page.slug)).toMatch(/^# .+/m);
      expect(source(page.slug).length, page.slug).toBeGreaterThan(600);
    }
  });

  it("covers both guides", () => {
    expect(DOCS_PAGES.filter((p) => p.section === "Builder guide").length).toBeGreaterThanOrEqual(5);
    expect(DOCS_PAGES.filter((p) => p.section === "Hunter guide").length).toBeGreaterThanOrEqual(5);
  });

  it("only links to docs pages that exist", () => {
    const slugs = new Set(DOCS_PAGES.map((p) => p.slug));
    for (const page of DOCS_PAGES) {
      for (const [, target] of source(page.slug).matchAll(/\]\(\/docs\/([a-z0-9-]+)/g)) {
        expect(slugs.has(target), `${page.slug} → ${target}`).toBe(true);
      }
    }
  });
});

describe("FE-093 markdown helpers", () => {
  it("slugifies headings like the MDX heading components", () => {
    expect(slugify("Before you start")).toBe("before-you-start");
    expect(slugify("What `create_mission` does!")).toBe("what-createmission-does");
  });

  it("extracts headings outside code fences only", () => {
    const md = "# T\n\n## One\n```bash\n## not a heading\n```\n### Two `x`\n";
    expect(extractHeadings(md)).toEqual([
      { depth: 2, text: "One", id: "one" },
      { depth: 3, text: "Two x", id: "two-x" },
    ]);
  });

  it("strips markdown to plain text", () => {
    expect(plainText("**Bold** and [link](/x) and `code`")).toBe("Bold and link and code");
  });
});

describe("FE-093 search", () => {
  const sections = DOCS_PAGES.flatMap((p) => sectionsForSearch(p.slug, p.title, source(p.slug)));
  const search = createDocsSearch(sections);

  it("returns results for \"proof\"", () => {
    const results = search.search("proof");
    expect(results.length).toBeGreaterThan(0);
    expect(results.map((r) => r.slug)).toEqual(expect.arrayContaining(["proof-of-test", "proofs"]));
  });

  it("links results to section anchors that exist on the page", () => {
    for (const result of search.search("webhook")) {
      if (!result.anchor) continue;
      expect(extractHeadings(source(result.slug)).map((h) => h.id)).toContain(result.anchor);
    }
  });

  it("returns nothing for empty or unknown queries", () => {
    expect(search.search("   ")).toEqual([]);
    expect(search.search("zzzxqv")).toEqual([]);
  });
});
