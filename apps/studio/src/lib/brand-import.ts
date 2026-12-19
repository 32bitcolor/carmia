import "server-only";
import {
  BrandKit, contrastReport, emptyDraft, inferFromSite, mergeDrafts, parseCss, parseMarkdown, parseSkillPackage, parseTailwindConfig, parseTokens, resolveDraft,
  type Draft, type LogoCandidate, type PackageFiles, type SiteFacts,
} from "@carmia/brand";
import type { Media } from "@carmia/schema";
import { unzipSync } from "fflate";
import { randomBytes } from "node:crypto";
import { processImage, saveAsset } from "./assets";
import type { SessionUser } from "./auth";
import { createKit, type KitRow } from "./brand-kits";
import { prisma } from "./db";
import { importPackagedFonts, sourceFont } from "./fonts";
import { publicUrl, safeFetch } from "./net";

const RENDERER_URL = process.env.RENDERER_URL ?? "http://localhost:3300";

export type ImportSource = { url: string } | { files: PackageFiles; name?: string } | { text: string; filename?: string };

/* ---------------------------------------------------------------- robots */

/** Is `path` allowed for us by the site's robots.txt? (Missing or unreadable robots.txt allows.) */
export async function robotsAllow(url: URL): Promise<boolean> {
  const txt = await safeFetch(`${url.origin}/robots.txt`, { maxBytes: 500_000, timeoutMs: 8000 }).then((r) => r.body.toString("utf8")).catch(() => "");
  if (!txt) return true;
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const val = m[2]!.trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === "allow" || key === "disallow") && val) cur.rules.push({ allow: key === "allow", path: val });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => (a.includes("carmiabot") || a.includes("courseforgebot"))));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  const path = url.pathname + url.search;
  const match = (p: string) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`).test(path);
  const hit = rules.filter((r) => match(r.path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return !hit || hit.allow;
}

/* ---------------------------------------------------------------- drafts */

async function draftFromUrl(input: string): Promise<{ draft: Draft; screenshot?: string }> {
  const url = await publicUrl(input);
  if (!(await robotsAllow(url))) throw new Error(`${url.hostname}'s robots.txt asks automated tools not to read that page.`);
  const r = await fetch(`${RENDERER_URL}/scrape`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({ url: url.href }),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  if (!r) throw new Error("The website reader isn't reachable right now.");
  if (!r.ok) throw new Error(`Couldn't read that website: ${await r.text()}`);
  const facts = (await r.json()) as SiteFacts & { screenshot?: string };
  return { draft: inferFromSite(facts), screenshot: facts.screenshot };
}

/** Guess what a single pasted text / file is. */
function draftFromText(text: string, filename = ""): Draft {
  const f = filename.toLowerCase();
  if (f.endsWith(".json") || /^\s*[{[]/.test(text)) return parseTokens(text, filename || "tokens.json");
  if (/tailwind\.config/.test(f) || /module\.exports|export default\s*\{/.test(text)) return parseTailwindConfig(text, filename || "tailwind.config.js");
  if (f.endsWith(".css") || (/--[\w-]+\s*:/.test(text) && !/^#\s/m.test(text))) return parseCss(text, filename || "theme.css");
  return parseMarkdown(text, filename || "SKILL.md");
}

const MAX_FILES = 400;
const MAX_UNZIPPED = 60 * 1024 * 1024;

/** Unzip an uploaded package safely (file count and total size are capped: no zip bombs). */
export function unzipPackage(zip: Uint8Array): PackageFiles {
  let total = 0;
  let count = 0;
  const out = unzipSync(zip, {
    filter: (f) => {
      if (f.name.endsWith("/") || /(^|\/)(__MACOSX|\.)/.test(f.name)) return false;
      if (!/\.(md|txt|json|css|js|cjs|mjs|ts|svg|png|jpe?g|webp|gif|woff2?|ttf|otf)$/i.test(f.name)) return false;
      total += f.originalSize;
      if (++count > MAX_FILES || total > MAX_UNZIPPED || f.originalSize > 20 * 1024 * 1024) throw new Error("That package is too large.");
      return true;
    },
  });
  const files: PackageFiles = {};
  for (const [name, data] of Object.entries(out)) files[name] = /\.(md|txt|json|css|js|cjs|mjs|ts)$/i.test(name) ? new TextDecoder().decode(data) : data;
  return files;
}

/* ---------------------------------------------------------------- assets */

async function storeImage(data: Buffer, name: string, uploaderId: string, maxEdge = 1200): Promise<Media> {
  const img = await processImage(data, { maxEdge });
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, img.data);
  await prisma.asset.create({ data: { key, name: name.slice(0, 200), mime: "image/webp", width: img.width, height: img.height, bytes: img.data.length, uploaderId } });
  return { src: `/assets/${key}`, alt: "", decorative: false, focal: { x: 0.5, y: 0.5 }, width: img.width, height: img.height };
}

async function storeLogo(l: LogoCandidate, files: PackageFiles | undefined, brand: string, uploaderId: string): Promise<Media | null> {
  let data: Buffer | null = null;
  if (l.png) data = Buffer.from(l.png, "base64");
  else if (l.src && files?.[l.src] !== undefined) {
    const v = files[l.src]!;
    data = Buffer.from(typeof v === "string" ? new TextEncoder().encode(v) : v);
  } else if (l.src) data = await safeFetch(l.src, { maxBytes: 5 * 1024 * 1024 }).then((r) => r.body).catch(() => null);
  if (!data) return null;
  const m = await storeImage(data, `${brand} logo (${l.kind})`, uploaderId).catch(() => null);
  return m && { ...m, alt: l.alt || `${brand} logo` };
}

/* ---------------------------------------------------------------- import */

export interface ImportResult {
  row: KitRow;
  notes: string[];
  report: ReturnType<typeof contrastReport>;
}

/**
 * Import a brand from a website, a skill package / design-system folder, or a
 * pasted file, and save it as a new (reviewable) kit: roles inferred, fonts
 * self-hosted where the license allows, logos captured.
 */
export async function importBrand(source: ImportSource, user: SessionUser, overrides: { name?: string } = {}): Promise<ImportResult> {
  if (user.role === "VIEWER") throw new Error("Viewers can't import brand kits.");
  let draft: Draft;
  let files: PackageFiles | undefined;
  let screenshot: string | undefined;
  if ("url" in source) ({ draft, screenshot } = await draftFromUrl(source.url));
  else if ("files" in source) {
    files = source.files;
    const hasDoc = Object.keys(files).some((p) => /\.md$/i.test(p));
    draft = hasDoc ? parseSkillPackage(files, source.name ?? "package") : mergeDrafts(emptyDraft("tokens", source.name ?? "files"), ...Object.entries(files).filter(([, v]) => typeof v === "string").map(([p, v]) => draftFromText(v as string, p)));
    if (!hasDoc) {
      // Binary files (logos, fonts) still count without a SKILL.md.
      const pkg = parseSkillPackage(Object.fromEntries(Object.entries(files).filter(([, v]) => typeof v !== "string")), source.name);
      draft.logos.push(...pkg.logos);
      draft.faces.push(...pkg.faces);
    }
  } else draft = draftFromText(source.text, source.filename);

  const resolved = resolveDraft(draft);
  const kit = resolved.kit;
  if (overrides.name) kit.name = overrides.name.slice(0, 80);
  const notes = [...kit.provenance.notes];

  // Fonts: packaged files first, then bundled / Google Fonts, else a stand-in.
  const packaged = async (family: string) => {
    if (!files) return [];
    const mine = draft.faces.filter((f) => f.family.toLowerCase() === family.toLowerCase() && files![f.url] instanceof Uint8Array);
    return importPackagedFonts(mine.map((f) => ({ ...f, data: files![f.url] as Uint8Array, name: f.url.split("/").pop()! })), user.id);
  };
  const { heading, body } = resolved.fonts;
  const headingWeight = heading.weight && heading.weight >= 500 ? heading.weight : 700;
  if (body.family.toLowerCase() === heading.family.toLowerCase()) {
    // One family for both roles: fetch it once with body weights, italics and the heading weight.
    const s = await sourceFont(body, "body", user.id, { faces: await packaged(body.family), weights: [400, 600, 700, headingWeight] });
    kit.typography.body = s.font;
    kit.typography.heading = { ...s.font, weight: headingWeight };
    if (s.note) notes.push(s.note);
  } else {
    const h = await sourceFont(heading, "heading", user.id, { faces: await packaged(heading.family) });
    const b = await sourceFont(body, "body", user.id, { faces: await packaged(body.family) });
    kit.typography.heading = h.font;
    kit.typography.body = b.font;
    for (const n of [h.note, b.note]) if (n && !notes.includes(n)) notes.push(n);
  }

  // Logos.
  for (const l of resolved.logos) {
    const media = await storeLogo(l, files, kit.name, user.id);
    if (media) kit.logo[l.kind] = media;
  }
  if (screenshot) {
    const shot = await storeImage(Buffer.from(screenshot, "base64"), `${kit.name} website`, user.id, 1440).catch(() => null);
    if (shot) kit.provenance.screenshot = shot.src;
  }
  kit.provenance.notes = notes;

  const row = await createKit(user, BrandKit.parse(kit));
  return { row, notes, report: contrastReport(row.kit) };
}
