import "server-only";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";

// turbopackIgnore: these are runtime paths; without it the build traces the whole repo into the image.
export const ASSET_DIR = process.env.ASSET_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), "data", "assets");

/** What can be uploaded, and how big. SVG is accepted but always rasterized (it can carry scripts). */
export const KINDS = {
  image: { mimes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/svg+xml"], max: 20 * 1024 * 1024 },
  // Cloudflare's free plan caps request bodies at 100 MB; larger videos need chunked uploads (later).
  video: { mimes: ["video/mp4", "video/webm"], max: 95 * 1024 * 1024 },
  captions: { mimes: ["text/vtt"], max: 1024 * 1024 },
  font: { mimes: ["font/woff2", "font/woff", "font/ttf", "font/otf"], max: 10 * 1024 * 1024 },
  audio: { mimes: ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/wav", "audio/x-wav", "audio/webm"], max: 60 * 1024 * 1024 },
  // Documents learners download (Attachment block). Never served inline as HTML.
  document: { mimes: [] as string[], max: 60 * 1024 * 1024 },
} as const;

/** Extensions accepted per kind (MIME types for audio and documents vary wildly between browsers). */
export const AUDIO_EXT = ["mp3", "m4a", "aac", "ogg", "oga", "wav", "weba"] as const;
const DOC_EXT = ["pdf", "docx", "xlsx", "pptx", "doc", "xls", "ppt", "odt", "ods", "odp", "csv", "txt", "md", "zip", "rtf", "key", "pages", "numbers"] as const;
type AssetKind = keyof typeof KINDS;

/**
 * Video and audio too big for one request (Cloudflare caps bodies at 100 MB) arrive as a chunked upload
 * (lib/chunked-upload.ts): the most each kind may be that way.
 */
export const CHUNKED_MAX = { video: 1024 * 1024 * 1024, audio: 300 * 1024 * 1024 } as const;
const mimeOfExt: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm" };

/** Checks a chunked asset upload before it starts (by name, as the browser can't be trusted on type). */
export function checkChunkedAsset(name: string, size: number) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const kind = (AUDIO_EXT as readonly string[]).includes(ext) ? "audio" : mimeOfExt[ext] ? "video" : null;
  if (!kind) throw new Error("Only video (MP4, WebM) and audio (MP3, M4A, OGG, WAV) can be this large.");
  const max = CHUNKED_MAX[kind];
  if (size > max) throw new Error(`That file is too large (max ${max >= 1 << 30 ? `${Math.round(max / (1 << 30))} GB` : `${Math.round(max / 1048576)} MB`}).`);
}

export function kindOf(mime: string, name: string): AssetKind | null {
  if (name.toLowerCase().endsWith(".vtt")) return "captions"; // browsers often send .vtt as text/plain or ""
  if (/\.(woff2?|ttf|otf)$/i.test(name)) return "font"; // font MIME types are inconsistent across browsers
  if (/\.svg$/i.test(name)) return "image";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if ((AUDIO_EXT as readonly string[]).includes(ext)) return "audio";
  if ((DOC_EXT as readonly string[]).includes(ext)) return "document";
  for (const [k, v] of Object.entries(KINDS)) if ((v.mimes as readonly string[]).includes(mime)) return k as AssetKind;
  return null;
}

const SAFE_KEY = /^[a-z0-9]+\.(webp|png|jpg|gif|avif|mp4|webm|vtt|woff2|woff|ttf|otf|mp3|m4a|aac|ogg|oga|wav|weba|pdf|docx|xlsx|pptx|doc|xls|ppt|odt|ods|odp|csv|txt|md|zip|rtf|key|pages|numbers)$/;
const TYPES: Record<string, string> = {
  webp: "image/webp", png: "image/png", jpg: "image/jpeg", gif: "image/gif", avif: "image/avif", mp4: "video/mp4", webm: "video/webm", vtt: "text/vtt; charset=utf-8",
  woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", wav: "audio/wav", weba: "audio/webm",
  pdf: "application/pdf", csv: "text/csv; charset=utf-8", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", zip: "application/zip", rtf: "application/rtf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation",
};

export { fontFormat } from "./font-file";
export const contentType = (key: string) => TYPES[key.split(".").pop()!] ?? "application/octet-stream";
const path = (key: string) => join(/* turbopackIgnore: true */ ASSET_DIR, key);

/** Stream a request body to a temp file, aborting past `max` bytes. Returns the temp path and size. */
export async function receive(body: ReadableStream<Uint8Array>, max: number): Promise<{ tmp: string; bytes: number }> {
  await mkdir(/* turbopackIgnore: true */ ASSET_DIR, { recursive: true });
  const tmp = path(`.upload-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      bytes += chunk.length;
      if (bytes > max) cb(new Error("TOO_LARGE"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), limit, createWriteStream(tmp));
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  return { tmp, bytes };
}

/**
 * Normalize an uploaded image: honor EXIF rotation, strip metadata (incl.
 * location), cap the long edge at 2400px and encode as WebP (animated GIFs
 * stay animated).
 */
export async function processImage(input: Buffer | string, opts: { maxEdge?: number } = {}): Promise<{ data: Buffer; width: number; height: number }> {
  // SVG is rendered by librsvg (no scripts run) at a density that gives a crisp raster.
  if (typeof input === "string") input = await readFile(input);
  const svg = /<svg[\s>]/i.test(input.subarray(0, 4096).toString("utf8"));
  const max = opts.maxEdge ?? 2400;
  const img = sharp(input, { animated: !svg, failOn: "error", ...(svg && { density: 288 }) }).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true });
  const { data, info } = await img.webp({ quality: 82, effort: 4 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.pageHeight ?? info.height };
}

const ORIGINAL: Record<string, { ext: string; mime: string }> = {
  png: { ext: "png", mime: "image/png" },
  jpeg: { ext: "jpg", mime: "image/jpeg" },
  gif: { ext: "gif", mime: "image/gif" },
  webp: { ext: "webp", mime: "image/webp" },
};

/**
 * "Keep original": the file's own bytes, unchanged (PNG, JPEG, GIF, WebP or AVIF; never SVG). It is still
 * decoded in full to prove it's a real image. Nothing is stripped, so camera metadata stays.
 */
export async function originalImage(input: Buffer | string): Promise<{ data: Buffer; width: number; height: number; ext: string; mime: string }> {
  if (typeof input === "string") input = await readFile(input);
  const s = sharp(input, { animated: true, failOn: "error" });
  const meta = await s.metadata();
  const fmt = meta.format === "heif" && meta.compression === "av1" ? { ext: "avif", mime: "image/avif" } : ORIGINAL[meta.format ?? ""];
  if (!fmt || !meta.width || !meta.height) throw new Error("Keep original works for PNG, JPEG, GIF, WebP and AVIF images.");
  await s.stats(); // decodes every pixel: a broken or disguised file fails here
  // EXIF orientations 5–8 are drawn rotated a quarter turn.
  const turned = (meta.orientation ?? 1) >= 5;
  const h = meta.pageHeight ?? meta.height;
  return { data: input, width: turned ? h : meta.width, height: turned ? meta.width : h, ...fmt };
}

/**
 * A picture from an imported course, as it should be stored: WebP like any upload, or the GIF as it came when it's a
 * recording with too many frames to encode again (a course must not lose it). Its first frame still has to decode.
 */
export async function importedImage(input: Buffer): Promise<{ data: Buffer; width: number; height: number; ext: string; mime: string }> {
  try {
    return { ...(await processImage(input)), ext: "webp", mime: "image/webp" };
  } catch (e) {
    const long = await sharp(input, { animated: true, limitInputPixels: false }).metadata().catch(() => null);
    if (long?.format !== "gif" || (long.pages ?? 1) < 2) throw e;
    const first = sharp(input, { failOn: "error" });
    const { width, height } = await first.metadata();
    await first.stats();
    return { data: input, width: width!, height: height!, ...ORIGINAL.gif! };
  }
}

export async function saveAsset(key: string, data: Buffer) {
  if (!SAFE_KEY.test(key)) throw new Error("bad key");
  await mkdir(/* turbopackIgnore: true */ ASSET_DIR, { recursive: true });
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path(key), data);
}

export async function moveIntoPlace(tmp: string, key: string) {
  if (!SAFE_KEY.test(key)) throw new Error("bad key");
  await rename(tmp, path(key));
}

/** Open an asset for serving, optionally a byte range (needed for video seeking). */
export async function openAsset(key: string, range?: string | null) {
  if (!SAFE_KEY.test(key)) return null;
  const s = await stat(path(key)).catch(() => null);
  if (!s?.isFile()) return null;
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : s.size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : s.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, s.size - 1);
    if (start > end) return { size: s.size, invalid: true as const };
    return { size: s.size, start, end, stream: createReadStream(path(key), { start, end }) };
  }
  return { size: s.size, stream: createReadStream(path(key)) };
}
