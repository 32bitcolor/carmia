import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

// turbopackIgnore: these are runtime paths; without it the build traces the whole repo into the image.
export const ASSET_DIR = process.env.ASSET_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), "data", "assets");
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
// SVG is deliberately excluded: it can carry scripts.
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const MAX_EDGE = 2400;

export function isAcceptedImage(mime: string) {
  return ACCEPTED.has(mime);
}

/**
 * Normalise an uploaded image: honour EXIF rotation, strip metadata (incl.
 * location), cap the long edge at 2400px and encode as WebP (animated GIFs
 * stay animated).
 */
export async function processImage(input: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const img = sharp(input, { animated: true, failOn: "error" }).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true });
  const { data, info } = await img.webp({ quality: 82, effort: 4 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.pageHeight ?? info.height };
}

const SAFE_KEY = /^[a-z0-9]+\.webp$/;

export async function saveAsset(key: string, data: Buffer) {
  if (!SAFE_KEY.test(key)) throw new Error("bad key");
  await mkdir(/* turbopackIgnore: true */ ASSET_DIR, { recursive: true });
  await writeFile(join(/* turbopackIgnore: true */ ASSET_DIR, key), data);
}

export async function readAsset(key: string): Promise<Buffer | null> {
  if (!SAFE_KEY.test(key)) return null;
  try {
    return await readFile(join(/* turbopackIgnore: true */ ASSET_DIR, key));
  } catch {
    return null;
  }
}
