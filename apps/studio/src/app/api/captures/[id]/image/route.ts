import { audit } from "@/lib/audit";
import { CaptureImageError, saveCaptureAsImage } from "@/lib/capture-image";
import { captureCaller } from "@/lib/web-captures";

/**
 * Save a capture's current version to the image library as an image designers can place in courses.
 * Body (all optional): { name, alt, folderId, showClick } → 201 { key, src, name, width, height, bytes, version }.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
  return c.run(async () => {
    try {
      const r = await saveCaptureAsImage(c.user, id, {
        name: str(body.name, 180),
        alt: str(body.alt, 500),
        folderId: typeof body.folderId === "string" && body.folderId ? body.folderId : null,
        showClick: body.showClick === true,
      });
      await audit(c.user, "webcapture.saved-as-image", { type: "capture", id }, { key: r.key, version: r.version });
      return Response.json(r, { status: 201 });
    } catch (e) {
      if (e instanceof CaptureImageError) return Response.json({ error: e.message }, { status: e.status });
      const msg = e instanceof Error ? e.message : String(e);
      return Response.json({ error: msg }, { status: /renderer/.test(msg) ? 503 : 500 });
    }
  });
}
