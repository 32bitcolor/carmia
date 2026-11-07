import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import sharp from "sharp";
import { saveAsset } from "./assets";
import { prisma } from "./db";

/**
 * Screen capture (docs/CAPTURE.md): capture profiles (a web app to screenshot, with an
 * encrypted sign-in), recipes (how to take one screenshot) and their versions (each an
 * image asset). The renderer service drives the browser; this module keeps the secrets.
 */

const RENDERER_URL = process.env.RENDERER_URL ?? "http://localhost:3300";

/* ------------------------------------------------------------- encryption */

/** AES-256-GCM with a key derived from SESSION_SECRET (changing that secret makes saved sign-ins unreadable). */
function key(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET isn't set.");
  return Buffer.from(hkdfSync("sha256", secret, "courseforge", "capture-credentials", 32));
}
export function seal(value: unknown): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body]));
}
export function open<T>(sealed: Uint8Array | null | undefined): T | null {
  if (!sealed) return null;
  try {
    const b = Buffer.from(sealed);
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ types */

import { pageName, type CaptureStep, type Highlight, type RecipeInput } from "./capture-types";
export type { CaptureStep, Highlight, RecipeInput };
export interface Credentials {
  username?: string;
  password?: string;
  totp?: string;
}

const ACTIONS = new Set(["goto", "click", "fill", "select", "press", "hover", "scroll", "wait"]);
/** Keep only well-formed steps and annotations (recipes come from people and AI assistants). */
export function cleanRecipe(r: RecipeInput) {
  const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    name: (str(r.name, 120) ?? "").trim() || "Screenshot",
    url: (str(r.url, 2000) ?? "").trim() || "/",
    steps: list(r.steps)
      .slice(0, 40)
      .filter((s): s is CaptureStep => !!s && ACTIONS.has((s as CaptureStep).action))
      .map((s) => ({ action: s.action, ...(str(s.target) && { target: str(s.target) }), ...(s.value !== undefined && { value: String(s.value).slice(0, 2000) }), ...(typeof s.ms === "number" && { ms: Math.min(Math.max(0, s.ms), 30_000) }) })),
    width: Math.min(Math.max(Math.round(Number(r.width) || 1440), 320), 3840),
    height: Math.min(Math.max(Math.round(Number(r.height) || 900), 240), 2400),
    scale: [1, 1.5, 2, 3].includes(Number(r.scale)) ? Number(r.scale) : 2,
    crop: str(r.crop)?.trim() || null,
    highlights: list(r.highlights)
      .slice(0, 20)
      .filter((h): h is Highlight => !!h && typeof (h as Highlight).target === "string")
      .map((h) => ({ target: h.target.slice(0, 500), ...(h.label && { label: String(h.label).slice(0, 40) }), ...(h.numbered && { numbered: true }), ...(/^#[0-9a-f]{6}$/i.test(h.color ?? "") && { color: h.color }) })),
    redactions: list(r.redactions).filter((x): x is string => typeof x === "string").slice(0, 30).map((x) => x.slice(0, 500)),
    ignore: list(r.ignore).filter((x): x is string => typeof x === "string").slice(0, 30).map((x) => x.slice(0, 500)),
    hide: list(r.hide).filter((x): x is string => typeof x === "string").slice(0, 30).map((x) => x.slice(0, 500)),
    alt: (str(r.alt, 500) ?? "").trim(),
  };
}

/** "*.example.com" or "console.example.com", lower case; from a comma or newline list. */
export function cleanHosts(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[\s,]+/);
  return [...new Set(parts.map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter((h) => /^(\*\.)?[a-z0-9.-]+(:\d+)?$/.test(h)))].slice(0, 20);
}

/* ---------------------------------------------------------------- capture */

type Recipe = Awaited<ReturnType<typeof prisma.captureRecipe.findUniqueOrThrow>>;
type Profile = Awaited<ReturnType<typeof prisma.captureProfile.findUniqueOrThrow>>;

/** A capture that failed, with a screenshot of where sign-in stopped (fields blacked out) when there is one. */
export class CaptureError extends Error {
  constructor(
    message: string,
    public screenshot?: string,
  ) {
    super(message);
  }
}
async function rendererError(r: Response, prefix: string): Promise<CaptureError> {
  if (r.headers.get("content-type")?.includes("json")) {
    const d = (await r.json().catch(() => ({}))) as { error?: string; screenshot?: string };
    return new CaptureError(`${prefix}: ${d.error ?? "unknown error"}`, d.screenshot ? `data:image/jpeg;base64,${d.screenshot}` : undefined);
  }
  return new CaptureError(`${prefix}: ${(await r.text()).slice(0, 700)}`);
}

/** What the renderer needs to sign in to a profile's app (secrets opened here, sent over the internal network). */
const profilePayload = (profile: Profile) => ({
  startUrl: profile.startUrl,
  allowedHosts: profile.allowedHosts,
  loginMode: profile.loginMode,
  loginSteps: profile.loginSteps ?? [],
  credentials: open<Credentials>(profile.credentials) ?? {},
  session: open(profile.session) ?? undefined,
  cleanup: profile.cleanup,
  hideSelectors: profile.hideSelectors,
  hideWords: profile.hideWords,
});

/** Drive the renderer: sign in (reusing the saved session), follow the recipe, return a PNG. */
export async function shoot(profile: Profile, recipe: ReturnType<typeof cleanRecipe>) {
  const r = await fetch(`${RENDERER_URL}/capture`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({ profile: profilePayload(profile), recipe }),
    signal: AbortSignal.timeout(150_000),
  }).catch(() => null);
  if (!r) throw new Error("The capture service isn't reachable right now.");
  if (!r.ok) throw await rendererError(r, "Capture failed");
  const d = (await r.json()) as { image: string; session: unknown; url: string; title: string; ignore: { x: number; y: number; width: number; height: number }[]; cleaned?: string[]; leftovers?: { selector: string; text: string }[] };
  // Keep the signed-in session for next time.
  await prisma.captureProfile.update({ where: { id: profile.id }, data: { session: seal(d.session), sessionAt: new Date() } });
  return { png: Buffer.from(d.image, "base64"), ignore: d.ignore, url: d.url, title: d.title, cleaned: d.cleaned ?? [], leftovers: d.leftovers ?? [] };
}

/** Store a capture as a lossless WebP image asset (UI text stays crisp). */
export async function storeImage(png: Buffer, name: string, userId: string) {
  const { data, info } = await sharp(png).webp({ lossless: true, effort: 4 }).toBuffer({ resolveWithObject: true });
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, data);
  await prisma.asset.create({ data: { key, name: `${name.slice(0, 180)}.webp`, mime: "image/webp", width: info.width, height: info.height, bytes: data.length, uploaderId: userId } });
  return { key, src: `/assets/${key}`, width: info.width, height: info.height };
}

/** Take a recipe's first capture (or a new one regardless of changes), stored as its next version. */
export async function captureRecipe(recipeId: string, userId: string, runId?: string) {
  const recipe = await prisma.captureRecipe.findUniqueOrThrow({ where: { id: recipeId }, include: { profile: true, versions: { orderBy: { version: "desc" }, take: 1 } } });
  const shot = await shoot(recipe.profile, cleanRecipe(recipe as unknown as RecipeInput));
  const img = await storeImage(shot.png, recipe.name, userId);
  const version = (recipe.versions[0]?.version ?? 0) + 1;
  await prisma.captureVersion.create({ data: { recipeId, version, assetKey: img.key, runId, ignoreRects: shot.ignore } });
  await prisma.captureRecipe.update({ where: { id: recipeId }, data: { checkedAt: new Date() } });
  return { ...img, version, ignore: shot.ignore, pageUrl: shot.url, pageTitle: shot.title, cleaned: shot.cleaned, leftovers: shot.leftovers };
}

export type { Recipe, Profile };

/* --------------------------------------------------------------- discovery */

/** A page's identity for de-duplication: host, path and single-page-app hash route; id-like segments as :id (same rules as the renderer). */
export function pageKey(url: string, base?: string): string {
  let u: URL;
  try {
    u = new URL(url, base);
  } catch {
    return url;
  }
  const hash = /^#!?\//.test(u.hash) ? u.hash.replace(/^#!?/, "").split("?")[0]!.replace(/\/$/, "") : "";
  const route = `${u.host}${u.pathname.replace(/\/$/, "") || "/"}${hash ? `#${hash}` : ""}`;
  const ID = /^(?:[0-9a-f]{16,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,})$/i;
  return route
    .split(/(?=[/#])/)
    .map((seg) => (ID.test(seg.replace(/^[/#]+/, "")) ? seg.replace(/[^/#].*$/, ":id") : seg))
    .join("");
}

export interface FoundPage {
  url: string;
  /** The navigation section it was found under ("Device Management"), when found through a menu. */
  section?: string;
  /** A name for the screenshot: the page's heading, or its title without the app's common suffix. */
  name: string;
  title: string;
  depth: number;
  /** Already has a screenshot in this profile. */
  captured: boolean;
}

/** Name pages from their headings, or from titles with the part every page shares (" | Admin Portal") removed. */
function namePages(pages: { url: string; title: string; heading: string; label?: string }[]): string[] {
  const titles = pages.map((p) => p.title.trim());
  let suffix = "";
  const m = /\s[|·–—-]\s[^|·–—-]+$/.exec(titles[0] ?? "");
  if (m && titles.filter((t) => t.endsWith(m[0])).length >= Math.max(2, titles.length * 0.6)) suffix = m[0];
  // A title most pages share (the app's name) says nothing about the page: name it from its address.
  const counts = new Map<string, number>();
  for (const t of titles) counts.set(t, (counts.get(t) ?? 0) + 1);
  const shared = (t: string) => pages.length > 2 && (counts.get(t) ?? 0) >= pages.length * 0.5;
  const used = new Map<string, number>();
  return pages.map((p, i) => {
    const title = suffix && titles[i]!.endsWith(suffix) ? titles[i]!.slice(0, -suffix.length) : titles[i]!;
    let base = (p.label || p.heading || (title && !shared(titles[i]!) ? title : "") || pageName(p.url)).trim().slice(0, 100);
    if (!base) base = "Page";
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n > 1 ? `${base} (${n})` : base;
  });
}

/** Follow an app's links to list its pages (never buttons, never sign-out or data-changing links). Keeps the renewed session. */
/** A running discovery's progress (from the renderer): { phase, found, queued, checking } or null. */
export async function discoveryProgress(jobId: string): Promise<{ phase: string; found: number; queued?: number; checking?: string } | null> {
  const r = await fetch(`${RENDERER_URL}/progress?id=${encodeURIComponent(jobId)}`, { headers: { "x-internal-secret": process.env.INTERNAL_SECRET ?? "" }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as never) : null;
}

export async function discoverPages(profileId: string, opts: { maxPages?: number; maxDepth?: number; budgetMs?: number; exclude?: string[]; jobId?: string } = {}) {
  const profile = await prisma.captureProfile.findUniqueOrThrow({ where: { id: profileId }, include: { recipes: { select: { url: true } } } });
  const r = await fetch(`${RENDERER_URL}/discover`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({
      profile: profilePayload(profile),
      maxPages: Math.min(Math.max(opts.maxPages ?? 150, 1), 500),
      maxDepth: Math.min(Math.max(opts.maxDepth ?? 3, 0), 6),
      budgetMs: opts.budgetMs ?? 10 * 60_000,
      exclude: (opts.exclude ?? []).slice(0, 30).map((x) => String(x).slice(0, 200)),
      jobId: opts.jobId,
    }),
    signal: AbortSignal.timeout((opts.budgetMs ?? 10 * 60_000) + 90_000),
  }).catch(() => null);
  if (!r) throw new Error("The capture service isn't reachable right now.");
  if (!r.ok) throw await rendererError(r, "Finding pages failed");
  const d = (await r.json()) as { pages: { url: string; title: string; heading: string; depth: number; label?: string; section?: string }[]; truncated: boolean; skipped: number; session: unknown };
  await prisma.captureProfile.update({ where: { id: profile.id }, data: { session: seal(d.session), sessionAt: new Date() } });
  const have = new Set(profile.recipes.map((x) => pageKey(x.url, profile.startUrl)));
  const names = namePages(d.pages);
  const pages: FoundPage[] = d.pages.map((p, i) => ({ url: p.url, name: names[i]!, title: p.title, depth: p.depth, captured: have.has(pageKey(p.url)), ...(p.section && { section: p.section }) }));
  return { pages, truncated: d.truncated, skipped: d.skipped };
}

/** Inspect a page of a profile's app (after the recipe's steps): the elements under points, where texts appear, its frames. */
export async function inspectPage(profileId: string, recipe: ReturnType<typeof cleanRecipe>, opts: { points?: { x: number; y: number }[]; texts?: string[] }) {
  const profile = await prisma.captureProfile.findUniqueOrThrow({ where: { id: profileId } });
  const r = await fetch(`${RENDERER_URL}/inspect`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({ profile: profilePayload(profile), recipe, points: (opts.points ?? []).slice(0, 10), texts: (opts.texts ?? []).slice(0, 10).map((t) => String(t).slice(0, 100)) }),
    signal: AbortSignal.timeout(150_000),
  }).catch(() => null);
  if (!r) throw new Error("The capture service isn't reachable right now.");
  if (!r.ok) throw await rendererError(r, "Inspecting failed");
  const d = (await r.json()) as Record<string, unknown> & { session?: unknown };
  return d;
}
