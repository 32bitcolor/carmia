import { audit } from "@/lib/audit";
import { CaptureImageError, parseView, previewCaptureImage, saveCaptureAsImage } from "@/lib/capture-image";
import { captureCaller } from "@/lib/web-captures";

/**
 * Save a capture to the image library, exactly as it's being looked at, as an image designers can place in courses.
 * Body (all optional): { name, alt, folderId, showClick, view: [{ cf, x, y }] (scroll positions), draft (with the
 * editor's unpublished changes), version, preview } → with preview: the picture itself (JPEG), nothing saved; else 201 { key, src, name, width, height, bytes, version }.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
  return c.run(async () => {
    const look = { showClick: body.showClick === true, view: parseView(body.view), draft: body.draft === true, version: Number.isInteger(body.version) && (body.version as number) > 0 ? (body.version as number) : undefined };
    try {
      if (body.preview === true) return new Response(new Uint8Array(await previewCaptureImage(id, look)), { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } });
      const r = await saveCaptureAsImage(c.user, id, {
        name: str(body.name, 180),
        alt: str(body.alt, 500),
        folderId: typeof body.folderId === "string" && body.folderId ? body.folderId : null,
        ...look,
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
