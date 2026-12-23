import "server-only";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { kitSwatches } from "@carmia/brand";
import { usedFaces } from "@carmia/design";
import { ASSET_DIR, contentType, saveAsset } from "./assets";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { listKits, type KitRow } from "./brand-kits";
import { replaceImageInDoc } from "./replace-image";
import { prisma } from "./db";
import { findImageUsage } from "./image-usage";
import { DEFAULT_FONT, fontFaces, frameOf, Markup, markupInner, OWN_FONTS, scaleMarkup, type MarkupFont } from "./image-markup";
import { withLiveDoc } from "./live-docs";
import { snapshotCapture } from "./renderer";

/*
 * The image editor (/images/edit/:key). An edited image is a new picture made from the untouched original plus its
 * marks; both are kept, so it can be edited again. Courses hold image addresses, so replacing an image points them
 * at the new one, as a screen update does: each course's owner reviews the change.
 */

export class ImageEditError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const KEY = /^[a-z0-9]+\.[a-z0-9]+$/;
const file = async (key: string) => {
  if (!KEY.test(key)) throw new ImageEditError("That image's file is missing.", 404);
  return readFile(join(/* turbopackIgnore: true */ ASSET_DIR, key)).catch(() => {
    throw new ImageEditError("That image's file is missing.", 404);
  });
};

/** A picture as the browser shows it: its size, and whether it can be drawn on. */
async function picture(key: string) {
  const data = await file(key);
  const meta = await sharp(data).metadata().catch(() => null);
  if (!meta?.width || !meta.height) throw new ImageEditError("That isn't an image Carmia can edit.");
  if ((meta.pages ?? 1) > 1) throw new ImageEditError("Animated images can't be edited: only the first frame would be left.");
  const turned = (meta.orientation ?? 1) >= 5; // (kept originals can carry a camera rotation)
  return { data, width: turned ? meta.height : meta.width, height: turned ? meta.width : meta.height };
}

export interface EditKit {
  id: string;
  name: string;
  isDefault: boolean;
  colors: string[];
  font: MarkupFont;
}

/** What the editor takes from a brand kit: its colors, and its body font if its files may be embedded. */
function editKit(row: KitRow): EditKit {
  const b = row.kit.typography.body;
  const own = OWN_FONTS[b.family];
  const faces = b.license === "unknown" ? [] : usedFaces(b.faces, [b.family]).filter((f) => f.style === "normal" && /^\/assets\/[a-z0-9]+\.(woff2|woff|ttf|otf)$/.test(f.src) && /^\d{3}( \d{3})?$/.test(f.weight));
  const font = own ? { family: b.family, faces: [{ src: `/markup-fonts/${own}.woff2`, weight: "100 900" }] } : faces.length ? { family: b.family.replace(/["'\\<>{};]/g, ""), faces: faces.map((f) => ({ src: f.src, weight: f.weight })) } : DEFAULT_FONT;
  return { id: row.id, name: row.name, isDefault: row.isDefault, colors: kitSwatches(row.kit), font };
}

/** Everything the editor opens with. */
export async function loadImageEdit(key: string) {
  const a = await prisma.asset.findUnique({ where: { key }, include: { capture: { select: { id: true, name: true, collectionId: true, deletedAt: true, collection: { select: { deletedAt: true } } } } } });
  if (!a || !a.mime.startsWith("image/")) throw new ImageEditError("That image isn't in the library any more.", 404);
  const saved = Markup.safeParse(a.markup);
  const base = saved.success && a.markupBase ? a.markupBase : a.key;
  const { width, height } = await picture(base);
  const markup: Markup = saved.success && a.markupBase ? scaleMarkup(saved.data, width, height) : { v: 1, width, height, crop: null, font: null, kitId: null, shapes: [] };
  const uses = (await findImageUsage([`/assets/${key}`])).get(`/assets/${key}`) ?? [];
  return { key, name: a.name.replace(/\.(webp|png|jpe?g|gif|avif|svg)$/i, ""), baseSrc: `/assets/${base}`, edited: base !== a.key, markup, courses: new Set(uses.map((u) => u.courseId)).size, kits: (await listKits()).map(editKit) };
}

const MAX_EDGE = 5120;

/** The finished picture: drawn by the renderer with the editor's own drawing code, then cut to size. */
export async function flatten(baseKey: string, m: Markup): Promise<{ data: Buffer; width: number; height: number }> {
  const { data } = await picture(baseKey);
  // The original's own bytes; only a photo carrying a camera rotation is turned upright first, losslessly.
  const meta = await sharp(data).metadata();
  const turn = (meta.orientation ?? 1) > 1;
  const upright = turn ? await sharp(data).rotate().png().toBuffer() : data;
  const mime = turn ? "image/png" : `image/${meta.format === "heif" ? "avif" : meta.format}`;
  const fonts = new Map<string, string>();
  for (const f of (m.font ?? DEFAULT_FONT).faces) {
    const own = /^\/markup-fonts\/([a-z-]+\.woff2)$/.exec(f.src)?.[1];
    const buf = own ? await readFile(join(/* turbopackIgnore: true */ process.cwd(), "public", "markup-fonts", own)).catch(() => null) : await file(f.src.replace("/assets/", "")).catch(() => null);
    if (buf) fonts.set(f.src, `data:${own ? "font/woff2" : contentType(f.src)};base64,${buf.toString("base64")}`);
  }
  const frame = frameOf(m);
  const [w, h] = [Math.max(1, Math.round(frame.w)), Math.max(1, Math.round(frame.h))];
  if (w > MAX_EDGE || h > MAX_EDGE) throw new ImageEditError(`That image is too large to edit (at most ${MAX_EDGE} pixels a side). Crop it first.`);
  // The renderer's window is at most 2560 a side: bigger pictures are drawn at double density.
  const scale = w > 2560 || h > 2560 ? 2 : 1;
  const [cw, ch] = [w / scale, h / scale];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="${frame.x} ${frame.y} ${w} ${h}" style="display:block;isolation:isolate">${markupInner(m, `data:${mime};base64,${upright.toString("base64")}`)}</svg>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontFaces(m.font ?? DEFAULT_FONT, (s) => fonts.get(s) ?? "data:,")}html,body{margin:0;background:transparent;overflow:hidden}</style></head><body>${svg}</body></html>`;
  const shot = await snapshotCapture({ html, viewport: { width: Math.ceil(cw), height: Math.ceil(ch) }, scroll: [], png: true, scale, transparent: true });
  const out = await sharp(Buffer.from(shot.image, "base64")).extract({ left: 0, top: 0, width: w, height: h }).webp({ lossless: true, effort: 4 }).toBuffer();
  return { data: out, width: w, height: h };
}

interface SavedEdit {
  key: string;
  src: string;
  name: string;
  width: number;
  height: number;
  /** Courses now showing it, and ones that use the earlier image but this person can't change. */
  courses: number;
  skipped: number;
}

/** Make the edited picture and put it in the library, with everything the one it came from has (folder, labels, screen…). */
async function store(userId: string, fromKey: string, baseKey: string, m: Markup, name?: string) {
  const from = await prisma.asset.findUniqueOrThrow({ where: { key: fromKey } });
  const pic = await flatten(baseKey, m);
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, pic.data);
  return prisma.asset.create({
    data: {
      key,
      name: `${(name?.trim() || from.name.replace(/\.(webp|png|jpe?g|gif|avif|svg)$/i, "")).slice(0, 180)}.webp`,
      mime: "image/webp",
      width: pic.width,
      height: pic.height,
      bytes: pic.data.length,
      uploaderId: userId,
      folderId: from.folderId,
      labels: from.labels,
      alt: from.alt,
      captureId: from.captureId,
      captureVersion: from.captureVersion,
      captureClick: from.captureClick,
      captureView: from.captureView ?? undefined,
      markup: m as object,
      markupBase: baseKey,
    },
  });
}

/**
 * Save an edit. "copy": a new image beside the one it was made from. "replace": the new one takes its place in the
 * library and in every course that shows it (each course's owner reviews the change).
 */
export async function saveImageEdit(user: SessionUser, key: string, input: unknown, o: { mode: "replace" | "copy"; name?: string }): Promise<SavedEdit> {
  const parsed = Markup.safeParse(input);
  if (!parsed.success) throw new ImageEditError("Something in this edit couldn't be read. Reload the editor and try again.");
  const old = await prisma.asset.findUnique({ where: { key } });
  if (!old || !old.mime.startsWith("image/")) throw new ImageEditError("That image isn't in the library any more.", 404);
  const base = Markup.safeParse(old.markup).success && old.markupBase ? old.markupBase : old.key;
  const { width, height } = await picture(base);
  const m = parsed.data;
  if (m.width !== width || m.height !== height) throw new ImageEditError("The image changed since the editor opened. Reload it and try again.", 409);
  const made = await store(user.id, key, base, m, o.name ?? (o.mode === "copy" ? `${old.name.replace(/\.\w+$/, "")} (edited)` : undefined));
  const src = `/assets/${made.key}`;
  let courses = 0;
  let skipped = 0;
  if (o.mode === "replace") {
    const uses = new Map(((await findImageUsage([`/assets/${key}`])).get(`/assets/${key}`) ?? []).map((u) => [u.courseId, u.courseTitle]));
    for (const courseId of uses.keys()) {
      try {
        const places = await withLiveDoc(courseId, user, "Image edit", (doc) => replaceImageInDoc(doc, new Set([`/assets/${key}`]), { src, width: made.width!, height: made.height! }), { write: true });
        if (!places.length) continue;
        await prisma.courseImageUpdate.create({ data: { courseId, captureId: old.captureId, imageName: made.name.replace(/\.webp$/, ""), fromSrc: places[0]!.was, toSrc: src, places: places.map(({ was: _, ...p }) => p) } });
        courses++;
      } catch {
        skipped++;
      }
    }
    // The earlier one leaves the library (archived: courses, exports and undo still have it) unless a course still shows it.
    if (!skipped) await prisma.asset.update({ where: { key }, data: { archivedAt: new Date() } });
  }
  await audit(user, "images.edited", { type: "image", id: made.id, label: made.name }, { mode: o.mode, marks: m.shapes.length, courses, skipped });
  return { key: made.key, src, name: made.name.replace(/\.webp$/, ""), width: made.width!, height: made.height!, courses, skipped };
}

/**
 * An image's marks on a newer picture of the same screen (a screen update): the fresh picture becomes the base, and
 * leaves the library, since the marked one stands for it.
 */
export async function carryMarkup(userId: string, old: { markup: unknown }, fresh: { key: string; src: string; width: number; height: number }) {
  const m = Markup.safeParse(old.markup);
  if (!m.success) return fresh;
  const made = await store(userId, fresh.key, fresh.key, scaleMarkup(m.data, fresh.width, fresh.height));
  await prisma.asset.update({ where: { key: fresh.key }, data: { archivedAt: new Date() } });
  return { ...fresh, key: made.key, src: `/assets/${made.key}`, width: made.width!, height: made.height! };
}
