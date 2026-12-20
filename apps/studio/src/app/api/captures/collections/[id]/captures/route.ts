import { CAPTURE_LIMITS, type CaptureUpload, sanitize } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { captureCaller, putHtml, readBody } from "@/lib/web-captures";

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
const cfId = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v) ? v : null);

/** Add a capture (cf-capture/1, optionally gzipped by the extension) to the end of a collection. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  let body: Partial<CaptureUpload>;
  try {
    body = JSON.parse(await readBody(req, CAPTURE_LIMITS.html + 1024 * 1024));
  } catch (e) {
    const big = e instanceof Error && (e.message === "TOO_LARGE" || /maxOutputLength|buffer/i.test(e.message));
    return Response.json({ error: big ? "That screen is too large to capture." : "That capture couldn't be read." }, { status: big ? 413 : 400 });
  }
  if (body.format !== "cf-capture/1" || typeof body.html !== "string" || !body.html.includes("data-cf=")) return Response.json({ error: "That isn't a capture from Carmia Capture. Update the extension." }, { status: 400 });
  if (body.html.length > CAPTURE_LIMITS.html) return Response.json({ error: "That screen is too large to capture." }, { status: 413 });
  const url = typeof body.url === "string" ? body.url.slice(0, 4000) : "";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "";
  const viewport = { width: Math.round(num(body.viewport?.width, 1, 10000)), height: Math.round(num(body.viewport?.height, 1, 10000)), dpr: num(body.viewport?.dpr, 1, 4) };
  const clickCf = cfId(body.click?.cf);
  const click = clickCf ? { cf: clickCf, x: Math.round(num(body.click?.x, -1e5, 1e5)), y: Math.round(num(body.click?.y, -1e5, 1e5)) } : null;
  const scroll = (Array.isArray(body.scroll) ? body.scroll : []).slice(0, 500).flatMap((s) => {
    const cf = cfId(s?.cf);
    return cf ? [{ cf, x: Math.round(num(s.x, 0, 1e6)), y: Math.round(num(s.y, 0, 1e6)) }] : [];
  });

  return c.run(async () => {
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    const { key, bytes } = await putHtml(sanitize(body.html!));
    const result = await prisma.$transaction(async (tx) => {
      const last = await tx.webCapture.findFirst({ where: { collectionId: id }, orderBy: { position: "desc" }, select: { position: true } });
      const position = (last?.position ?? 0) + 1;
      const cap = await tx.webCapture.create({
        data: { collectionId: id, position, name: title || `Screen ${position}`, url, title, viewport, click: click ?? undefined, scroll, createdById: c.user.id },
      });
      await tx.webCaptureVersion.create({ data: { captureId: cap.id, n: 1, htmlKey: key, bytes, source: "capture", createdById: c.user.id } });
      await tx.webCaptureCollection.update({ where: { id }, data: { updatedAt: new Date() } });
      const count = await tx.webCapture.count({ where: { collectionId: id } });
      return { id: cap.id, position, count };
    });
    return Response.json(result, { status: 201 });
  });
}
