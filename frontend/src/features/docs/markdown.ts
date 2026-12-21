/**
 * FE-093: pure helpers shared by the build-time index, the table of contents
 * and the MDX heading components, so anchors always line up.
 */

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[`*_~[\]()<>]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export interface DocHeading {
  depth: 2 | 3;
  text: string;
  id: string;
}

/** Strip inline markdown so headings and search text read as plain words. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__|\*|_)(.*?)\1/g, "$2")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\|?[-:|\s]+\|?$/gm, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split source into lines outside fenced code blocks (with fence flag). */
function* linesOutsideCode(source: string): Generator<{ line: string; inCode: boolean }> {
  let inCode = false;
  for (const line of source.split("\n")) {
    if (/^\s*```/.test(line)) {
      inCode = !inCode;
      yield { line, inCode: true };
      continue;
    }
    yield { line, inCode };
  }
}

export function extractHeadings(source: string): DocHeading[] {
  const headings: DocHeading[] = [];
  for (const { line, inCode } of linesOutsideCode(source)) {
    if (inCode) continue;
    const match = /^(##|###)\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const text = plainText(match[2]);
    headings.push({ depth: match[1] === "##" ? 2 : 3, text, id: slugify(text) });
  }
  return headings;
}

export interface SearchSection {
  /** Unique id: `<slug>#<anchor>`. */
  id: string;
  slug: string;
  pageTitle: string;
  heading: string;
  anchor: string;
  text: string;
}

/** Split a page into one search record per `##`/`###` section. Code is included. */
export function sectionsForSearch(slug: string, pageTitle: string, source: string): SearchSection[] {
  const sections: SearchSection[] = [];
  let heading = pageTitle;
  let anchor = "";
  let buffer: string[] = [];
  const flush = () => {
    const text = plainText(buffer.join("\n").replace(/^#\s+.*$/m, "").replace(/```\w*/g, ""));
    if (text || anchor === "") {
      sections.push({ id: `${slug}#${anchor}`, slug, pageTitle, heading, anchor, text });
    }
    buffer = [];
  };
  for (const { line, inCode } of linesOutsideCode(source)) {
    const match = !inCode && /^(##|###)\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) {
      flush();
      heading = plainText(match[2]);
      anchor = slugify(heading);
      continue;
    }
    buffer.push(line);
  }
  flush();
  return sections;
}
