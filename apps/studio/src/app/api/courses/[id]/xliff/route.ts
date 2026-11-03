import { currentUser } from "@/lib/auth";
import { exportXliff, importXliff } from "@/lib/translations";

/** GET ?lang=fr: the XLIFF 2.0 file for translating the course into French. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const lang = new URL(req.url).searchParams.get("lang") ?? "";
  try {
    const r = await exportXliff(user, id, lang);
    return new Response(r.xml, { headers: { "content-type": "application/xliff+xml; charset=utf-8", "content-disposition": `attachment; filename="${r.filename}"` } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 400 });
  }
}

/** POST the translated XLIFF file (as the request body): creates or updates the translation. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const xml = await req.text();
  if (xml.length > 8_000_000) return Response.json({ error: "That file is too large (8 MB at most)." }, { status: 413 });
  try {
    return Response.json(await importXliff(user, id, xml));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Import failed." }, { status: 400 });
  }
}
