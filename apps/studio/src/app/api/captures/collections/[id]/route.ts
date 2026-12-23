import { VIEWPORT_LIMITS } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { captureCaller } from "@/lib/web-captures";

/**
 * One collection, for a capture session starting: its name, screen size and screen count. With ?recapture=all (or
 * comma-separated capture ids), also the screens to take again, in order: { recapture: [{ id, position, name, url, viewport, kind }] }.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return c;
  return c.run(async () => {
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, name: true, appUrl: true, viewportWidth: true, viewportHeight: true, _count: { select: { captures: { where: { deletedAt: null } } } } } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    const want = new URL(req.url).searchParams.get("recapture");
    let recapture: { id: string; position: number; name: string; url: string; viewport: { width: number; height: number }; kind: string }[] | undefined;
    if (want) {
      const ids = want === "all" ? null : want.split(",").filter((x) => /^[\w-]{1,64}$/.test(x)).slice(0, 500);
      const rows = await prisma.webCapture.findMany({ where: { collectionId: id, ...(ids ? { id: { in: ids } } : {}) }, orderBy: { position: "asc" }, select: { id: true, position: true, name: true, url: true, viewport: true, kind: true } });
      recapture = rows.map((r) => {
        const v = (r.viewport ?? {}) as { width?: number; height?: number };
        return { id: r.id, position: r.position, name: r.name, url: r.url, viewport: { width: v.width ?? col.viewportWidth, height: v.height ?? col.viewportHeight }, kind: r.kind };
      });
    }
    return Response.json({ id: col.id, name: col.name, appUrl: col.appUrl, viewport: { width: col.viewportWidth, height: col.viewportHeight }, count: col._count.captures, recapture });
  });
}

/** Change a collection: { name?, viewport? { width, height } }. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => null)) as { name?: unknown; viewport?: { width?: unknown; height?: unknown } } | null;
  if (!body) return Response.json({ error: "Send the changes as JSON." }, { status: 400 });
  const data: { name?: string; viewportWidth?: number; viewportHeight?: number } = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 200);
  const w = body.viewport?.width, h = body.viewport?.height;
  if (typeof w === "number" && typeof h === "number") {
    if (!(w >= VIEWPORT_LIMITS.minWidth && w <= VIEWPORT_LIMITS.maxWidth && h >= VIEWPORT_LIMITS.minHeight && h <= VIEWPORT_LIMITS.maxHeight))
      return Response.json({ error: `Screen sizes go from ${VIEWPORT_LIMITS.minWidth}×${VIEWPORT_LIMITS.minHeight} to ${VIEWPORT_LIMITS.maxWidth}×${VIEWPORT_LIMITS.maxHeight}.` }, { status: 400 });
    data.viewportWidth = Math.round(w);
    data.viewportHeight = Math.round(h);
  }
  return c.run(async () => {
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    await prisma.webCaptureCollection.update({ where: { id }, data: { ...data, updatedAt: new Date() } });
    return Response.json({ ok: true });
  });
}
