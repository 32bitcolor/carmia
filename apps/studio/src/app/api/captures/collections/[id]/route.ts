import { VIEWPORT_LIMITS } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { captureCaller, collectionGroups } from "@/lib/web-captures";

/** One collection, for a capture session starting: its screen size and its simulations so far. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return c;
  return c.run(async () => {
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, name: true, appUrl: true, viewportWidth: true, viewportHeight: true, _count: { select: { captures: true } } } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    return Response.json({ id: col.id, name: col.name, appUrl: col.appUrl, viewport: { width: col.viewportWidth, height: col.viewportHeight }, count: col._count.captures, groups: await collectionGroups(id) });
  });
}

/**
 * Change a collection: { name?, viewport? { width, height }, groups? [{ key, name }] } (renaming simulations, as the
 * capture bar's review screen does at Finish).
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => null)) as { name?: unknown; viewport?: { width?: unknown; height?: unknown }; groups?: unknown } | null;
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
  const groups = (Array.isArray(body.groups) ? body.groups : []).slice(0, 200).flatMap((g: { key?: unknown; name?: unknown }) =>
    typeof g?.key === "string" && /^[\w-]{0,64}$/.test(g.key) && typeof g.name === "string" && g.name.trim() ? [{ key: g.key, name: g.name.trim().slice(0, 120) }] : [],
  );
  return c.run(async () => {
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    await prisma.$transaction([
      prisma.webCaptureCollection.update({ where: { id }, data: { ...data, updatedAt: new Date() } }),
      ...groups.map((g) => prisma.webCapture.updateMany({ where: { collectionId: id, groupKey: g.key }, data: { groupName: g.name } })),
    ]);
    return Response.json({ ok: true, groups: await collectionGroups(id) });
  });
}
