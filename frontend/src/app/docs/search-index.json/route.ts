import { buildSearchIndex } from "@/features/docs/source";

/** FE-093: the docs search index, generated once at build time. */
export const dynamic = "force-static";

export async function GET() {
  return Response.json(await buildSearchIndex());
}
