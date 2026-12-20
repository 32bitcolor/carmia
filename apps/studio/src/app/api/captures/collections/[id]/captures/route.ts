import { CAPTURE_LIMITS, captureBlockedReason, type CaptureUpload, isSafeImage, sanitize } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { capturePolicy, captureCaller, describeElement, imageCaptureHtml, isSha, putHtml, readBody, stepFields } from "@/lib/web-captures";

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
const cfId = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v) ? v : null);

/** What the extension sends besides the capture itself (0.4): the kind, the simulation and the step. */
type Upload = Partial<CaptureUpload> & {
  kind?: "web" | "image";
  /** A screenshot: the PNG or JPEG, uploaded first like any capture file. */
  image?: { sha256?: unknown; mime?: unknown };
  groupKey?: unknown;
  groupName?: unknown;
  stepText?: unknown;
  stepType?: unknown;
};

/**
 * Add a capture to the end of a collection: a web capture (cf-capture/1, optionally gzipped by the extension), or
 * a screenshot (kind "image": its picture already uploaded as a capture file). Refused for sites the organization's
 * capture policy doesn't allow.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  let body: Upload;
  try {
    body = JSON.parse(await readBody(req, CAPTURE_LIMITS.html + 1024 * 1024));
  } catch (e) {
    const big = e instanceof Error && (e.message === "TOO_LARGE" || /maxOutputLength|buffer/i.test(e.message));
    return Response.json({ error: big ? "That screen is too large to capture." : "That capture couldn't be read." }, { status: big ? 413 : 400 });
  }
  const image = body.kind === "image";
  if (body.format !== "cf-capture/1") return Response.json({ error: "That isn't a capture from Carmia Capture. Update the extension." }, { status: 400 });
  const imageSha = image && typeof body.image?.sha256 === "string" && isSha(body.image.sha256) ? body.image.sha256 : null;
  if (image ? !imageSha : typeof body.html !== "string" || !body.html.includes("data-cf=")) return Response.json({ error: "That isn't a capture from Carmia Capture. Update the extension." }, { status: 400 });
  if (!image && body.html!.length > CAPTURE_LIMITS.html) return Response.json({ error: "That screen is too large to capture." }, { status: 413 });
  const url = typeof body.url === "string" ? body.url.slice(0, 4000) : "";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "";
  const viewport = { width: Math.round(num(body.viewport?.width, 1, 10000)), height: Math.round(num(body.viewport?.height, 1, 10000)), dpr: num(body.viewport?.dpr, 1, 4) };
  const clickCf = image ? "" : cfId(body.click?.cf);
  const hasPoint = typeof body.click?.x === "number" && typeof body.click?.y === "number";
  // A screenshot's click has no element, only where it was (cf "").
  const click = clickCf !== null && (clickCf || hasPoint) && body.click ? { cf: clickCf, x: Math.round(num(body.click.x, -1e5, 1e5)), y: Math.round(num(body.click.y, -1e5, 1e5)) } : null;
  const scroll = image
    ? []
    : (Array.isArray(body.scroll) ? body.scroll : []).slice(0, 500).flatMap((s) => {
        const cf = cfId(s?.cf);
        return cf ? [{ cf, x: Math.round(num(s.x, 0, 1e6)), y: Math.round(num(s.y, 0, 1e6)) }] : [];
      });
  const step = stepFields(body);

  return c.run(async () => {
    const blocked = captureBlockedReason(url, await capturePolicy(c.user.orgId));
    if (blocked) return Response.json({ error: blocked, blocked: true }, { status: 403 });
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, viewportWidth: true, viewportHeight: true } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    let html: string;
    if (imageSha) {
      // The picture must be this organization's, and a picture.
      const asset = await prisma.webCaptureAsset.findFirst({ where: { sha256: imageSha }, select: { mime: true } });
      if (!asset || !isSafeImage(asset.mime)) return Response.json({ error: "Upload the screenshot before saving it." }, { status: 400 });
      html = imageCaptureHtml(imageSha, title);
    } else html = sanitize(body.html!);
    const { key, bytes } = await putHtml(html);
    const result = await prisma.$transaction(async (tx) => {
      const last = await tx.webCapture.findFirst({ where: { collectionId: id }, orderBy: { position: "desc" }, select: { position: true } });
      const position = (last?.position ?? 0) + 1;
      const cap = await tx.webCapture.create({
        data: { collectionId: id, position, name: title || `Screen ${position}`, url, title, viewport, click: click ?? undefined, scroll, kind: image ? "image" : "web", ...step, createdById: c.user.id },
      });
      await tx.webCaptureVersion.create({ data: { captureId: cap.id, n: 1, htmlKey: key, bytes, source: "capture", createdById: c.user.id } });
      // A collection made without a screen size takes its first capture's.
      const size = col.viewportWidth && col.viewportHeight ? {} : { viewportWidth: viewport.width, viewportHeight: viewport.height };
      await tx.webCaptureCollection.update({ where: { id }, data: { updatedAt: new Date(), ...size } });
      const count = await tx.webCapture.count({ where: { collectionId: id } });
      return { id: cap.id, position, count };
    });
    // What was clicked, in words, so the bar can suggest the step ("Select the button “Add user”").
    const clicked = clickCf ? describeElement(html, clickCf) : null;
    return Response.json({ ...result, kind: image ? "image" : "web", clicked }, { status: 201 });
  });
}
