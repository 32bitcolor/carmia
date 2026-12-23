import "server-only";
import { namedFonts } from "@carmia/schema/text-style";
import { courseBackgrounds, prepareThemes, resolveTheme, usedFaces } from "@carmia/design";
import type { Course } from "@carmia/schema";
import { zipSync, type Zippable } from "fflate";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { ASSET_DIR } from "./assets";
import type { LanguageEdition } from "./multilang";
import { packageFiles } from "./storyline";

// Runtime paths (turbopackIgnore keeps the bundler from tracing the whole repo).
export const PLAYER_DIR = process.env.PLAYER_EXPORT_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), "..", "player", "dist-export");
const PUBLIC_DIR = join(/* turbopackIgnore: true */ process.cwd(), "public");
const STORED = /\.(woff2?|webp|jpe?g|png|gif|avif|mp4|webm|zip)$/i; // already compressed

const STORYLINE = /^\/storyline\/([0-9a-f]{24})\/(.+)$/;

/** Every local media URL in the course (uploaded assets, bundled samples, and the entry page of each Storyline package). */
export function mediaUrls(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string" && (/^\/(assets|golden)\/[\w.-]+$/.test(value) || STORYLINE.test(value))) out.add(value);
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
/** Only the font files the course's heading, body and UI fonts use go into a package (a library family may carry many more). */
export function withUsedFonts(course: Course): Course {
  const faces = course.theme.fonts ?? [];
  const inText = course.theme.textFonts ?? [];
  if (!faces.length && !inText.length) return course;
  const b = course.theme.brand;
  const t = resolveTheme(course.theme, courseBackgrounds(course));
  const used = usedFaces(faces, [b.headingFont, b.bodyFont, b.uiFont, t.fonts.heading.family, t.fonts.body.family, t.fonts.ui?.family]);
  const words = inText.length ? usedFaces(inText, namedFonts(JSON.stringify([course.lessons, course.description, course.banks, course.glossary, course.footnotes]))) : [];
  return used.length === faces.length && words.length === inText.length ? course : { ...course, theme: { ...course.theme, fonts: used, ...(inText.length && { textFonts: words }) } };
}

export async function webFiles(full: Course, extraHead = "", languages: LanguageEdition[] = []): Promise<{ files: Zippable; missing: string[] }> {
  const course = withUsedFonts(full);
  // Multi-language packages: every language's media (the same structure, so mostly the same files).
  const all = [...mediaUrls([course, ...languages.map((l) => l.course)])];
  const urls = all.filter((u) => !STORYLINE.test(u));
  const map = new Map(urls.map((u) => [u, `media/${basename(u)}`]));
  // A Storyline package is a whole folder: bundle it under media/storyline/<id>/ and point the block at its entry page.
  const packages = new Map<string, string>();
  for (const u of all) {
    const m = STORYLINE.exec(u);
    if (m) {
      map.set(u, `media/storyline/${m[1]}/${m[2]}`);
      packages.set(m[1]!, u);
    }
  }
  const exported = rewrite(course, map);
  // Each language carries the original's (used) fonts and theme: they share one look.
  const editions = languages.map((l) => ({ locale: l.locale, course: rewrite({ ...l.course, theme: course.theme }, map) }));
  const payload = JSON.stringify({ course: exported, themes: prepareThemes(exported.theme, courseBackgrounds(exported)), ...(editions.length && { languages: editions }) }).replace(/</g, "\\u003c");

  const indexHtml = await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "index.html"), "utf8").catch(() => {
    throw new Error("The export player isn't built. Run: pnpm --filter @carmia/player build:export");
  });
  const title = course.title.replace(/[<>&"]/g, "");
  const html = indexHtml
    // Function replacers: "$'" or "$&" in a course's text must not be read as replacement patterns.
    .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
    .replace("</head>", () => `  <script id="cf-course" type="application/json">${payload}</script>\n${extraHead}  </head>`);

  const enc = new TextEncoder();
  const files: Zippable = { "index.html": [enc.encode(html), { level: 6 }] };
  for (const f of await readdir(join(/* turbopackIgnore: true */ PLAYER_DIR, "assets"))) {
    files[`assets/${f}`] = [new Uint8Array(await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "assets", f))), { level: STORED.test(f) ? 0 : 6 }];
  }
  const missing: string[] = [];
  for (const [id, u] of packages) {
    const pkg = await packageFiles(id);
    if (!Object.keys(pkg).length) missing.push(u);
    for (const [name, data] of Object.entries(pkg)) files[`media/storyline/${id}/${name}`] = [data, { level: STORED.test(name) ? 0 : 6 }];
  }
  for (const u of urls) {
    const data = await readMedia(u);
    if (data) files[map.get(u)!] = [new Uint8Array(data), { level: STORED.test(u) ? 0 : 6 }];
    else missing.push(u);
  }
  files["README.txt"] = [enc.encode(`${course.title}\n\nOpen index.html in a browser, or upload this folder to any static web host.\nMade with Carmia.\n`), { level: 6 }];
  return { files, missing };
}

export async function buildWebExport(course: Course, languages: LanguageEdition[] = []): Promise<{ zip: Uint8Array; missing: string[] }> {
  const { files, missing } = await webFiles(course, "", languages);
  return { zip: zipSync(files), missing };
}
