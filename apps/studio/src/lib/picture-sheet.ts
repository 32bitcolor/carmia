import "server-only";
import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";
import { ASSET_DIR } from "./assets";
import { prisma } from "./db";

/** Pictures for assistants to look at: several on one numbered sheet, or one by itself. */

/**
 * A picture a course or the image library holds: one of this organization's uploads, or one that ships with Carmia.
 * Null for anything else (pictures still on other websites aren't fetched).
 */
export async function readPicture(src: string): Promise<Buffer | null> {
  const key = /^\/assets\/([a-z0-9]+\.[a-z0-9]+)$/.exec(src)?.[1];
  if (key) {
    const a = await prisma.asset.findUnique({ where: { key }, select: { mime: true } });
    return a?.mime.startsWith("image/") ? readFile(join(/* turbopackIgnore: true */ ASSET_DIR, key)).catch(() => null) : null;
  }
  if (!/^\/golden\/[\w./-]+$/.test(src) || normalize(src) !== src) return null;
  return readFile(join(/* turbopackIgnore: true */ process.cwd(), "public", src)).catch(() => null);
}

/** The pictures side by side with their numbers (JPEG, base64), or null if none could be read. `first`: the first one's number. */
export async function pictureSheet(load: (() => Promise<Buffer | null>)[], o: { width: number; height: number; columns: number; fit: "cover" | "contain"; first?: number }): Promise<string | null> {
  const sharp = (await import("sharp")).default;
  const { width: W, height: H, columns: COLS, fit, first = 1 } = o;
  const GAP = 6;
  const tiles = await Promise.all(
    load.map(async (get, i) => {
      try {
        const data = await get();
        if (!data) return null;
        const img = await sharp(data).resize(W, H, { fit, background: "#ffffff" }).flatten({ background: "#ffffff" }).toBuffer();
        const label = Buffer.from(`<svg width="${W}" height="${H}"><rect x="6" y="6" width="38" height="28" rx="6" fill="rgba(0,0,0,0.75)"/><text x="25" y="26" font-family="sans-serif" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">${first + i}</text></svg>`);
        return { input: await sharp(img).composite([{ input: label }]).toBuffer(), i };
      } catch {
        return null;
      }
    }),
  );
  const ok = tiles.filter((t): t is NonNullable<typeof t> => !!t);
  if (!ok.length) return null;
  const cols = Math.min(COLS, load.length);
  const rows = Math.ceil(load.length / COLS);
  const sheet = await sharp({ create: { width: cols * W + (cols + 1) * GAP, height: rows * H + (rows + 1) * GAP, channels: 3, background: "#1b1d22" } })
    .composite(ok.map(({ input, i }) => ({ input, left: GAP + (i % COLS) * (W + GAP), top: GAP + Math.floor(i / COLS) * (H + GAP) })))
    .jpeg({ quality: 70 })
    .toBuffer();
  return sheet.toString("base64");
}

/** One picture, small enough to send (at most `edge` pixels a side), with its real size. */
export async function onePicture(data: Buffer, edge = 1568): Promise<{ data: string; width: number; height: number; shown: { width: number; height: number } }> {
  const sharp = (await import("sharp")).default;
  const meta = await sharp(data).metadata();
  const turned = (meta.orientation ?? 1) >= 5;
  const [width, height] = turned ? [meta.height!, meta.width!] : [meta.width!, meta.height!];
  const { data: out, info } = await sharp(data).rotate().resize(edge, edge, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer({ resolveWithObject: true });
  return { data: out.toString("base64"), width, height, shown: { width: info.width, height: info.height } };
}
