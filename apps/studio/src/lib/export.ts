import "server-only";
import { courseBackgrounds, prepareThemes } from "@courseforge/design";
import type { Course } from "@courseforge/schema";
import { zipSync, type Zippable } from "fflate";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { ASSET_DIR } from "./assets";

// Runtime paths (turbopackIgnore keeps the bundler from tracing the whole repo).
export const PLAYER_DIR = process.env.PLAYER_EXPORT_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), "..", "player", "dist-export");
const PUBLIC_DIR = join(/* turbopackIgnore: true */ process.cwd(), "public");
const STORED = /\.(woff2?|webp|jpe?g|png|gif|avif|mp4|webm|zip)$/i; // already compressed

/** Every local media URL in the course (uploaded assets and bundled samples). */
export function mediaUrls(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string" && /^\/(assets|golden)\/[\w.-]+$/.test(value)) out.add(value);
  else if (Array.isArray(value)) value.forEach((v) => mediaUrls(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => mediaUrls(v, out));
  return out;
}

export function rewrite<T>(value: T, map: Map<string, string>): T {
  if (typeof value === "string") return (map.get(value) ?? value) as T;
  if (Array.isArray(value)) return value.map((v) => rewrite(v, map)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v, map)])) as T;
  return value;
}

async function readMedia(url: string): Promise<Uint8Array | null> {
  const name = basename(url);
  const file = url.startsWith("/assets/") ? join(/* turbopackIgnore: true */ ASSET_DIR, name) : join(/* turbopackIgnore: true */ PUBLIC_DIR, "golden", name);
  return readFile(file).catch(() => null);
}

/**
 * The files of a self-contained website: the player (classic script, so it
 * opens from file://), the course and its precomputed themes embedded in
 * index.html, and exactly the media the course uses under media/. `extraHead`
 * is injected into <head> (the LMS packager adds its launch config there).
 */
export async function webFiles(course: Course, extraHead = ""): Promise<{ files: Zippable; missing: string[] }> {
  const urls = [...mediaUrls(course)];
  const map = new Map(urls.map((u) => [u, `media/${basename(u)}`]));
  const exported = rewrite(course, map);
  const payload = JSON.stringify({ course: exported, themes: prepareThemes(exported.theme, courseBackgrounds(exported)) }).replace(/</g, "\\u003c");

  const indexHtml = await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "index.html"), "utf8").catch(() => {
    throw new Error("The export player isn't built. Run: pnpm --filter @courseforge/player build:export");
  });
  const title = course.title.replace(/[<>&"]/g, "");
  const html = indexHtml
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace("</head>", `  <script id="cf-course" type="application/json">${payload}</script>\n${extraHead}  </head>`);

  const enc = new TextEncoder();
  const files: Zippable = { "index.html": [enc.encode(html), { level: 6 }] };
  for (const f of await readdir(join(/* turbopackIgnore: true */ PLAYER_DIR, "assets"))) {
    files[`assets/${f}`] = [new Uint8Array(await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "assets", f))), { level: STORED.test(f) ? 0 : 6 }];
  }
  const missing: string[] = [];
  for (const u of urls) {
    const data = await readMedia(u);
    if (data) files[map.get(u)!] = [new Uint8Array(data), { level: STORED.test(u) ? 0 : 6 }];
    else missing.push(u);
  }
  files["README.txt"] = [enc.encode(`${course.title}\n\nOpen index.html in a browser, or upload this folder to any static web host.\nMade with CourseForge.\n`), { level: 6 }];
  return { files, missing };
}

export async function buildWebExport(course: Course): Promise<{ zip: Uint8Array; missing: string[] }> {
  const { files, missing } = await webFiles(course);
  return { zip: zipSync(files), missing };
}
