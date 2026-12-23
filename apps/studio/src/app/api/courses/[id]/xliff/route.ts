import { currentUser } from "@/lib/auth";
import { exportXliff, importXliff } from "@/lib/translations";
import { errorText } from "@/lib/error-text";

/** GET ?lang=fr[&glossary=<id>]: the XLIFF 2.0 file for translating the course into French (with the glossary's terms). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const lang = new URL(req.url).searchParams.get("lang") ?? "";
  try {
    const r = await exportXliff(user, id, lang, new URL(req.url).searchParams.get("glossary"));
    return new Response(r.xml, { headers: { "content-type": "application/xliff+xml; charset=utf-8", "content-disposition": `attachment; filename="${r.filename}"` } });
  } catch (e) {
    return Response.json({ error: errorText(e, "Export failed.") }, { status: 400 });
  }
}

/** POST the translated XLIFF file (as the request body): creates or updates the translation. ?glossary=<id> checks it against that glossary. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const xml = await req.text();
  if (xml.length > 8_000_000) return Response.json({ error: "That file is too large (8 MB at most)." }, { status: 413 });
  try {
    return Response.json(await importXliff(user, id, xml, new URL(req.url).searchParams.get("glossary")));
  } catch (e) {
    return Response.json({ error: errorText(e, "Import failed.") }, { status: 400 });
  }
}
