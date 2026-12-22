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
  /** Where the person had scrolled things to (readScroll). Default: as captured. */
  view?: View;
  /** Scroll this element into view instead (for assistants, which can't scroll). */
  show?: string;
  /** With the editor's unpublished changes. */
  draft?: boolean;
  /** An earlier version. */
  version?: number;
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

export type View = { cf: string; x: number; y: number }[];

/** A view from a request: where things are scrolled to, by data-cf id. Undefined when none was sent. */
export function parseView(v: unknown): View | undefined {
  if (!Array.isArray(v)) return undefined;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(-1e6, Math.min(1e6, x)) : 0);
  return v
    .slice(0, 2000)
    .filter((s): s is { cf: string } => !!s && typeof s === "object" && typeof (s as { cf?: unknown }).cf === "string" && /^[\w-]{1,60}$/.test((s as { cf: string }).cf))
    .map((s) => ({ cf: s.cf, x: n((s as { x?: unknown }).x), y: n((s as { y?: unknown }).y) }));
}

/**
 * The capture exactly as someone is looking at it: a version (default: the current one), or the editor's draft, at the
 * scroll positions they left it at. Without a view, as captured.
 */
async function shoot(captureId: string, o: Pick<SaveAsImage, "view" | "show" | "draft" | "version" | "showClick">, png: boolean) {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, include: { collection: { select: { name: true } } } });
  if (!cap) throw new CaptureImageError("Capture not found.", 404);
  const version = o.version ?? cap.version;
  const html = o.draft ? (await (await import("./capture-edits")).draftHtml(cap.id)).html : await captureHtml(cap.id, version);
  if (!html) throw new CaptureImageError("This capture's page is missing.", 404);
  const vp = cap.viewport as { width: number; height: number };
  const { forSnapshot } = await import("@carmia/capture/server");
  const still = forSnapshot(html);
  // A view is the whole truth: what it doesn't list is at its start (not where it was when captured).
  const scroll = o.view ?? [...(Array.isArray(cap.scroll) ? (cap.scroll as View) : []), ...still.scroll];
  const click = cap.click as { cf?: string } | null;
  const shot = await snapshotCapture({ html: await inlinedCapture(still.html), viewport: vp, scroll, show: o.show ?? null, mark: o.showClick && click?.cf ? click.cf : null, png, scale: png ? await scaleFor(html, cap.kind, vp.width) : 1 });
  return { cap, version: o.draft ? cap.version : version, shot };
}

/** What Save as image would save, small, to look at first. */
export async function previewCaptureImage(captureId: string, o: SaveAsImage): Promise<Buffer> {
  return Buffer.from((await shoot(captureId, o, false)).shot.image, "base64");
}

/**
 * A capture as an image in the image library: exactly what the person is looking at (its edits, and where it's
 * scrolled to), lossless WebP, linked back to the screen, version and view.
 */
export async function saveCaptureAsImage(user: { id: string }, captureId: string, o: SaveAsImage = {}) {
  if (o.folderId && !(await prisma.imageFolder.findUnique({ where: { id: o.folderId }, select: { id: true } }))) throw new CaptureImageError("That folder doesn't exist.", 404);
  const { cap, version, shot } = await shoot(captureId, o, true);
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
      captureVersion: version,
      captureView: o.view || o.show ? (o.view ?? shot.view ?? []) : undefined,
      captureClick: !!o.showClick,
    },
  });
  return { key: asset.key, src: `/assets/${asset.key}`, alt: asset.alt, name, width: info.width, height: info.height, bytes: data.length, version };
}
