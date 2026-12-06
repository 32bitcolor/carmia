import "server-only";
import { unzipSync } from "fflate";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import { ASSET_DIR } from "./assets";
import { injectBridge, isHtml } from "./storyline-bridge";

/**
 * Articulate Storyline web publishes. A publish is a folder of HTML, JavaScript
 * and media that the author zips; we unpack it under ASSET_DIR/storyline/<id>/
 * and serve it from /storyline/<id>/... (see the route), always sandboxed:
 * it is somebody else's JavaScript.
 */
export const STORYLINE_DIR = join(/* turbopackIgnore: true */ ASSET_DIR, "storyline");
export const MAX_ZIP = 95 * 1024 * 1024; // Cloudflare's free plan caps request bodies near 100 MB
const MAX_FILES = 8000;
const MAX_TOTAL = 600 * 1024 * 1024; // uncompressed: guards against zip bombs
const MAX_ONE = 250 * 1024 * 1024;
export const ID = /^[0-9a-f]{24}$/;

/** The path inside a zip, made safe: forward slashes, no drive, no ".." or absolute parts. null = skip it. */
export function safePath(raw: string): string | null {
  const p = raw.replace(/\\/g, "/");
  if (!p || p.endsWith("/") || p.includes("\0") || /^[a-z]:/i.test(p)) return null;
  const parts = p.split("/").filter((x) => x && x !== ".");
  if (!parts.length || parts.some((x) => x === "..")) return null;
  if (parts[0] === "__MACOSX" || parts.some((x) => x === ".DS_Store" || x === "Thumbs.db")) return null;
  return parts.join("/");
}

// An LMS publish's index_lms.html loads Storyline's SCORM driver, which reports through the bridge (storyline-bridge.ts):
// it comes first so the block can decide the course result. Web publishes only have story.html.
const CANDIDATES = ["index_lms.html", "story.html", "index.html", "story_html5.html", "presentation.html", "index_lms_html5.html"];

/** The page that starts the content: from imsmanifest.xml / tincan.xml when present, otherwise the usual names. */
export function findEntry(files: string[], text: (name: string) => string | undefined): string | null {
  const has = new Set(files);
  const fromManifest = (() => {
    const ims = text("imsmanifest.xml");
    if (ims) for (const m of ims.matchAll(/<resource\b[^>]*\bhref\s*=\s*"([^"]+)"/gi)) {
      const href = safePath(decodeURI(m[1]!.split("?")[0]!));
      if (href && has.has(href) && /\.html?$/i.test(href)) return href;
    }
    const tin = text("tincan.xml");
    const launch = tin?.match(/<launch\b[^>]*>\s*([^<\s]+)\s*</i)?.[1];
    const href = launch && safePath(decodeURI(launch.split("?")[0]!));
    return href && has.has(href) ? href : null;
  })();
  const named = CANDIDATES.find((c) => has.has(c));
  return named ?? fromManifest ?? files.find((f) => /\.html?$/i.test(f) && !f.includes("/")) ?? null;
}

export class StorylineError extends Error {}

/**
 * Unpack a zip into STORYLINE_DIR/<id>. Rejects zips that are bombs, too big, or
 * contain no web content. Returns the entry page (relative) and the unpacked size.
 */
export async function installStoryline(zipFile: string, id: string): Promise<{ entry: string; files: number; bytes: number }> {
  const zip = new Uint8Array(await readFile(zipFile));
  // Pass 1: sizes only (nothing is inflated), so a zip bomb is refused before it costs memory.
  const infos: { name: string; size: number }[] = [];
  try {
    unzipSync(zip, { filter: (f) => (infos.push({ name: f.name, size: f.originalSize }), false) });
  } catch {
    throw new StorylineError("That isn't a readable .zip file.");
  }
  const kept = infos.map((i) => ({ ...i, path: safePath(i.name) })).filter((i): i is typeof i & { path: string } => !!i.path);
  if (!kept.length) throw new StorylineError("The zip is empty.");
  if (kept.length > MAX_FILES) throw new StorylineError(`The zip has too many files (max ${MAX_FILES}).`);
  if (kept.some((i) => i.size > MAX_ONE) || kept.reduce((n, i) => n + i.size, 0) > MAX_TOTAL) throw new StorylineError("The zip is too large once unpacked (max 600 MB).");

  // Zips from "Compress folder" usually wrap everything in one top-level folder: drop it.
  const top = new Set(kept.map((i) => i.path.split("/")[0]));
  const strip = top.size === 1 && kept.every((i) => i.path.includes("/")) ? `${[...top][0]}/` : "";
  const rel = (p: string) => (strip && p.startsWith(strip) ? p.slice(strip.length) : p);
  const want = new Map(kept.map((i) => [i.name, rel(i.path)]));
  const data = unzipSync(zip, { filter: (f) => want.has(f.name) });

  const names = [...want.values()];
  const decoder = new TextDecoder();
  const text = (n: string) => {
    const src = [...want.entries()].find(([, v]) => v === n)?.[0];
    return src && data[src] ? decoder.decode(data[src]) : undefined;
  };
  const entry = findEntry(names, text);
  if (!entry) throw new StorylineError("No Storyline web content found: expected story.html, index.html or an imsmanifest.xml that points to a page. Publish for “Web” (or LMS) and zip the output folder.");

  const dest = join(STORYLINE_DIR, id);
  const tmp = join(STORYLINE_DIR, `.tmp-${id}`);
  await rm(tmp, { recursive: true, force: true });
  let bytes = 0;
  try {
    for (const [name, relPath] of want) {
      const buf = data[name];
      if (!buf) continue;
      const target = join(tmp, ...relPath.split("/"));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, buf);
      bytes += buf.length;
    }
    await rm(dest, { recursive: true, force: true });
    await rename(tmp, dest);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return { entry, files: want.size, bytes };
}

/** Resolve a request path inside a package, or null if it escapes the folder or isn't a file. */
export async function resolveFile(id: string, parts: string[]): Promise<{ file: string; size: number } | null> {
  if (!ID.test(id)) return null;
  const rel = parts.map((p) => decodeURIComponent(p));
  if (rel.some((p) => !p || p === "." || p === ".." || p.includes("/") || p.includes("\\") || p.includes("\0"))) return null;
  const file = join(STORYLINE_DIR, id, ...rel);
  const st = await stat(file).catch(() => null);
  return st?.isFile() ? { file, size: st.size } : null;
}
export const openFile = (file: string, start?: number, end?: number) => createReadStream(file, start === undefined ? undefined : { start, end });

/** Every file of a package as zip paths relative to its folder (for web / LMS exports). */
export async function packageFiles(id: string): Promise<Record<string, Uint8Array>> {
  if (!ID.test(id)) return {};
  const out: Record<string, Uint8Array> = {};
  const walk = async (dir: string, prefix: string) => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.isDirectory()) await walk(join(dir, e.name), posix.join(prefix, e.name));
      else if (e.isFile()) {
        const data = new Uint8Array(await readFile(join(dir, e.name)));
        // Exports carry the bridge too, so a Storyline block can decide the result inside an LMS.
        out[posix.join(prefix, e.name)] = isHtml(e.name) ? new TextEncoder().encode(injectBridge(new TextDecoder().decode(data))) : data;
      }
    }
  };
  await walk(join(STORYLINE_DIR, id), "");
  return out;
}

export async function removePackage(id: string) {
  if (ID.test(id)) await rm(join(STORYLINE_DIR, id), { recursive: true, force: true });
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json", xml: "application/xml", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", wasm: "application/wasm",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", avif: "image/avif", bmp: "image/bmp",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", eot: "application/vnd.ms-fontobject",
  mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", webm: "video/webm", vtt: "text/vtt; charset=utf-8", pdf: "application/pdf",
};
export const typeOf = (name: string) => TYPES[name.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
