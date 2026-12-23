import { listHelp } from "@/lib/help";

/** Every article's words, for the search box: fetched when someone starts searching, not with every page. */
export function GET() {
  const index = listHelp().map((a) => ({ slug: a.slug, title: a.title, summary: a.summary, section: a.section, headings: a.toc, text: a.text }));
  return Response.json(index, { headers: { "Cache-Control": "public, max-age=300" } });
}
