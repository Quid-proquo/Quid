import type { MDXComponents } from "mdx/types";
import type { ReactNode } from "react";
import Link from "next/link";
import { CodeBlock } from "@/features/docs/CodeBlock";
import { slugify } from "@/features/docs/markdown";

/** Flatten heading children to text so anchors match the table of contents. */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "object" && "props" in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

/**
 * FE-093: styling for docs MDX. Required by @next/mdx in the App Router.
 */
const components: MDXComponents = {
  h1: ({ children }) => <h1 className="mb-4 text-3xl font-black uppercase tracking-tight">{children}</h1>,
  h2: ({ children }) => (
    <h2 id={slugify(textOf(children))} className="mt-10 mb-3 scroll-mt-24 text-xl font-black uppercase">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 id={slugify(textOf(children))} className="mt-6 mb-2 scroll-mt-24 text-lg font-bold">
      {children}
    </h3>
  ),
  p: ({ children }) => <p className="my-3 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="my-3 list-disc space-y-1 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="my-3 list-decimal space-y-1 pl-6">{children}</ol>,
  a: ({ href = "", children }) =>
    href.startsWith("/") || href.startsWith("#") ? (
      <Link href={href} className="font-semibold underline">
        {children}
      </Link>
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
        {children}
      </a>
    ),
  code: ({ children }) => <code className="border border-foreground/30 bg-muted px-1 py-0.5 font-mono text-[0.9em]">{children}</code>,
  pre: (props) => <CodeBlock {...props} />,
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-2 border-foreground text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-foreground/40 bg-muted px-3 py-2 text-left font-bold">{children}</th>,
  td: ({ children }) => <td className="border border-foreground/40 px-3 py-2 align-top">{children}</td>,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
