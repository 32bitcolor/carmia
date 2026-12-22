/**
 * A capture as Carmia Capture uploads it (cf-capture/1, optionally gzipped; or a screenshot, kind "image"), read and
 * checked the same way for a new capture (POST /api/captures/collections/:id/captures) and a recapture
 * (POST /api/captures/:id/recapture).
 */
import { CAPTURE_LIMITS, type CaptureUpload, isSafeImage, sanitize } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { imageCaptureHtml, isSha, putHtml, readBody } from "@/lib/web-captures";

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
const cfId = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v) ? v : null);

/** What the extension sends besides the capture itself: the kind (web page or screenshot). */
type Upload = Partial<CaptureUpload> & {
  kind?: "web" | "image";
  /** A screenshot: the PNG or JPEG, uploaded first like any capture file. */
  image?: { sha256?: unknown; mime?: unknown };
};

export interface ParsedUpload {
  kind: "web" | "image";
  /** The page (web), not yet sanitized; null for a screenshot. */
  rawHtml: string | null;
  imageSha: string | null;
  url: string;
  title: string;
  viewport: { width: number; height: number; dpr: number };
  click: { cf: string; x: number; y: number } | null;
  clickCf: string | null;
  scroll: { cf: string; x: number; y: number }[];
}

const notCapture = () => Response.json({ error: "That isn't a capture from Carmia Capture. Update the extension." }, { status: 400 });

/** Read and check an upload. A Response is an error to send back. */
export async function parseUpload(req: Request): Promise<ParsedUpload | Response> {
  let body: Upload;
  try {
    body = JSON.parse(await readBody(req, CAPTURE_LIMITS.html + 1024 * 1024));
  } catch (e) {
    const big = e instanceof Error && (e.message === "TOO_LARGE" || /maxOutputLength|buffer/i.test(e.message));
    return Response.json({ error: big ? "That screen is too large to capture." : "That capture couldn't be read." }, { status: big ? 413 : 400 });
  }
  const image = body.kind === "image";
  if (body.format !== "cf-capture/1") return notCapture();
  const imageSha = image && typeof body.image?.sha256 === "string" && isSha(body.image.sha256) ? body.image.sha256 : null;
  if (image ? !imageSha : typeof body.html !== "string" || !body.html.includes("data-cf=")) return notCapture();
  if (!image && body.html!.length > CAPTURE_LIMITS.html) return Response.json({ error: "That screen is too large to capture." }, { status: 413 });
  const clickCf = image ? "" : cfId(body.click?.cf);
  const hasPoint = typeof body.click?.x === "number" && typeof body.click?.y === "number";
  return {
    kind: image ? "image" : "web",
    rawHtml: image ? null : body.html!,
    imageSha,
    url: typeof body.url === "string" ? body.url.slice(0, 4000) : "",
    title: typeof body.title === "string" ? body.title.trim().slice(0, 300) : "",
    viewport: { width: Math.round(num(body.viewport?.width, 1, 10000)), height: Math.round(num(body.viewport?.height, 1, 10000)), dpr: num(body.viewport?.dpr, 1, 4) },
    clickCf: clickCf || null,
    // A screenshot's click has no element, only where it was (cf "").
    click: clickCf !== null && (clickCf || hasPoint) && body.click ? { cf: clickCf, x: Math.round(num(body.click.x, -1e5, 1e5)), y: Math.round(num(body.click.y, -1e5, 1e5)) } : null,
    scroll: image
      ? []
      : (Array.isArray(body.scroll) ? body.scroll : []).slice(0, 500).flatMap((s) => {
          const cf = cfId(s?.cf);
          return cf ? [{ cf, x: Math.round(num(s.x, 0, 1e6)), y: Math.round(num(s.y, 0, 1e6)) }] : [];
        }),
  };
}

/** The page to store: the sanitized capture, or a screenshot's one-image page (its picture must be this organization's). */
export async function uploadPage(u: ParsedUpload): Promise<string | Response> {
  if (u.imageSha) {
    const asset = await prisma.webCaptureAsset.findFirst({ where: { sha256: u.imageSha }, select: { mime: true } });
    if (!asset || !isSafeImage(asset.mime)) return Response.json({ error: "Upload the screenshot before saving it." }, { status: 400 });
    return imageCaptureHtml(u.imageSha, u.title);
  }
  return sanitize(u.rawHtml!);
}

/** Add a read and checked capture to the end of a collection, as version 1 of a new screen. */
export async function addCapture(userId: string, col: { id: string; viewportWidth: number; viewportHeight: number }, u: ParsedUpload, html: string, name = ""): Promise<{ id: string; position: number; count: number }> {
  const { key, bytes } = await putHtml(html);
  return prisma.$transaction(async (tx) => {
    const last = await tx.webCapture.findFirst({ where: { collectionId: col.id }, orderBy: { position: "desc" }, select: { position: true } });
    const position = (last?.position ?? 0) + 1;
    const cap = await tx.webCapture.create({
      data: { collectionId: col.id, position, name: name || u.title || `Screen ${position}`, url: u.url, title: u.title, viewport: u.viewport, click: u.click ?? undefined, scroll: u.scroll, kind: u.kind, createdById: userId },
    });
    await tx.webCaptureVersion.create({ data: { captureId: cap.id, n: 1, htmlKey: key, bytes, source: "capture", createdById: userId } });
    // A collection made without a screen size takes its first capture's.
    const size = col.viewportWidth && col.viewportHeight ? {} : { viewportWidth: u.viewport.width, viewportHeight: u.viewport.height };
    await tx.webCaptureCollection.update({ where: { id: col.id }, data: { updatedAt: new Date(), ...size } });
    return { id: cap.id, position, count: await tx.webCapture.count({ where: { collectionId: col.id } }) };
  });
}
