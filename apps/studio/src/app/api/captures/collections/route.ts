import { prisma } from "@/lib/db";
import { captureCaller } from "@/lib/web-captures";

/** Capture collections, newest first, with their capture counts. */
export async function GET(req: Request) {
  const c = await captureCaller(req);
  if (c instanceof Response) return c;
  return c.run(async () => {
    const rows = await prisma.webCaptureCollection.findMany({ orderBy: { updatedAt: "desc" }, take: 200, select: { id: true, name: true, appUrl: true, viewportWidth: true, viewportHeight: true, updatedAt: true, _count: { select: { captures: { where: { deletedAt: null } } } } } });
    return Response.json({ collections: rows.map((r) => ({ id: r.id, name: r.name, appUrl: r.appUrl, viewport: { width: r.viewportWidth, height: r.viewportHeight }, updatedAt: r.updatedAt, count: r._count.captures })) });
  });
}

/** Start a collection: { name, appUrl?, viewport? { width, height } }. */
export async function POST(req: Request) {
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => null)) as { name?: unknown; appUrl?: unknown; viewport?: { width?: unknown; height?: unknown } } | null;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 200) : "";
  if (!name) return Response.json({ error: "Give the collection a name." }, { status: 400 });
  const appUrl = typeof body?.appUrl === "string" && /^https?:\/\//.test(body.appUrl) ? body.appUrl.slice(0, 2000) : "";
  const dim = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(10000, Math.round(v))) : 0);
  return c.run(async () => {
    const row = await prisma.webCaptureCollection.create({ data: { name, appUrl, viewportWidth: dim(body?.viewport?.width), viewportHeight: dim(body?.viewport?.height), createdById: c.user.id } });
    return Response.json({ id: row.id, name: row.name, count: 0 }, { status: 201 });
  });
}
