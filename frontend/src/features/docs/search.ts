import { Document } from "flexsearch";
import type { SearchSection } from "./markdown";

export interface DocsSearchIndex {
  search(query: string, limit?: number): SearchSection[];
}

/**
 * FE-093: FlexSearch document index over heading + body + page title.
 * Results are ranked heading matches first, then body matches.
 */
export function createDocsSearch(sections: SearchSection[]): DocsSearchIndex {
  const byId = new Map(sections.map((section) => [section.id, section]));
  type Doc = SearchSection & Record<string, string>;
  const index = new Document<Doc>({
    tokenize: "forward",
    document: { id: "id", index: ["heading", "text", "pageTitle"] },
  });
  for (const section of sections) index.add(section as Doc);

  return {
    search(query, limit = 8) {
      const q = query.trim();
      if (!q) return [];
      const fieldResults = index.search(q, { limit, index: ["heading", "pageTitle", "text"] });
      const ordered: string[] = [];
      for (const field of fieldResults) {
        for (const id of field.result) {
          const key = String(id);
          if (!ordered.includes(key)) ordered.push(key);
        }
      }
      return ordered
        .slice(0, limit)
        .map((id) => byId.get(id))
        .filter((section): section is SearchSection => Boolean(section));
    },
  };
}
