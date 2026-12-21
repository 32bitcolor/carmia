import "server-only";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { saveAsset } from "./assets";
import { prisma } from "./db";
import { snapshotCapture } from "./renderer";
import { assetFile, captureHtml, inlinedCapture } from "./web-captures";
import { readFile } from "node:fs/promises";

export class CaptureImageError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface SaveAsImage {
  /** Library name (default: "<collection> – <screen>"). */
  name?: string;
  /** Default alt text for courses (default: the screen's page title or name). */
  alt?: string;
  folderId?: string | null;
  /** Outline the element clicked next (coral), as a "click here" cue. */
  showClick?: boolean;
}

/** How dense to render: screenshots at their own pixel density, web captures at 2× so UI text stays sharp. */
async function scaleFor(html: string, kind: string, width: number) {
  if (kind !== "image") return 2;
  const sha = /cf-asset:([0-9a-f]{64})/.exec(html)?.[1];
  const f = sha && assetFile(sha);
  const buf = f ? await readFile(f).catch(() => null) : null;
  const w = buf ? (await sharp(buf).metadata().catch(() => null))?.width : null;
  return w && width ? Math.max(1, Math.min(2, w / width)) : 1;
}

/**
 * A capture's current (published) version as an image in the image library: rendered as people see it (its
 * edits, scroll positions, dates kept current), lossless WebP, linked back to the screen and version.
 */
export async function saveCaptureAsImage(user: { id: string }, captureId: string, o: SaveAsImage = {}) {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, include: { collection: { select: { name: true } } } });
  if (!cap) throw new CaptureImageError("Capture not found.", 404);
  if (o.folderId && !(await prisma.imageFolder.findUnique({ where: { id: o.folderId }, select: { id: true } }))) throw new CaptureImageError("That folder doesn't exist.", 404);
  const html = await captureHtml(cap.id);
  if (!html) throw new CaptureImageError("This capture's page is missing.", 404);
  const vp = cap.viewport as { width: number; height: number };
  const { forSnapshot } = await import("@carmia/capture/server");
  const view = forSnapshot(html);
  const scroll = [...(Array.isArray(cap.scroll) ? (cap.scroll as { cf: string; x: number; y: number }[]) : []), ...view.scroll];
  const click = cap.click as { cf?: string } | null;
  const shot = await snapshotCapture({ html: await inlinedCapture(view.html), viewport: vp, scroll, mark: o.showClick && click?.cf ? click.cf : null, png: true, scale: await scaleFor(html, cap.kind, vp.width) });
  const { data, info } = await sharp(Buffer.from(shot.image, "base64")).webp({ lossless: true, effort: 4 }).toBuffer({ resolveWithObject: true });
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, data);
  const name = (o.name?.trim() || `${cap.collection.name} – ${cap.name}`).slice(0, 180);
  const asset = await prisma.asset.create({
    data: {
      key,
      name: `${name}.webp`,
      mime: "image/webp",
      width: info.width,
      height: info.height,
      bytes: data.length,
      uploaderId: user.id,
      alt: (o.alt ?? (cap.title || cap.name)).slice(0, 500),
      folderId: o.folderId ?? null,
      captureId: cap.id,
      captureVersion: cap.version,
      captureClick: !!o.showClick,
    },
  });
  return { key: asset.key, src: `/assets/${asset.key}`, alt: asset.alt, name, width: info.width, height: info.height, bytes: data.length, version: cap.version };
}
