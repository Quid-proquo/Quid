import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DOCS_PAGES, getDocsPage, neighbours } from "@/features/docs/manifest";
import { getTableOfContents } from "@/features/docs/source";

/** FE-093: every docs page is generated at build time; unknown slugs 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return DOCS_PAGES.map((page) => ({ slug: page.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = getDocsPage((await params).slug);
  if (!page) return {};
  return { title: `${page.title} | Docs`, description: page.description, alternates: { canonical: `/docs/${page.slug}` } };
}

export default async function DocsPageRoute({ params }: Props) {
  const { slug } = await params;
  const page = getDocsPage(slug);
  if (!page) notFound();

  const { default: Content } = await import(`../../../../content/docs/${slug}.mdx`);
  const toc = await getTableOfContents(slug);
  const { prev, next } = neighbours(slug);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_200px]">
      <article className="min-w-0">
        <p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">{page.section}</p>
        <Content />
        <nav aria-label="Pagination" className="mt-12 flex justify-between gap-4 border-t-2 border-foreground pt-4 text-sm">
          {prev ? (
            <Link href={`/docs/${prev.slug}`} className="font-bold underline">
              ← {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={`/docs/${next.slug}`} className="font-bold underline">
              {next.title} →
            </Link>
          )}
        </nav>
      </article>
      {toc.length > 0 && (
        <aside className="hidden lg:block">
          <nav aria-label="On this page" className="sticky top-24 text-sm">
            <p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">On this page</p>
            <ul className="space-y-1">
              {toc.map((heading) => (
                <li key={heading.id} className={heading.depth === 3 ? "pl-3" : undefined}>
                  <a href={`#${heading.id}`} className="hover:underline">
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      )}
    </div>
  );
}
