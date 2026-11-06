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

import type { CaptureStep, Highlight, RecipeInput } from "./capture-types";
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

/** Drive the renderer: sign in (reusing the saved session), follow the recipe, return a PNG. */
export async function shoot(profile: Profile, recipe: ReturnType<typeof cleanRecipe>) {
  const r = await fetch(`${RENDERER_URL}/capture`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({
      profile: {
        startUrl: profile.startUrl,
        allowedHosts: profile.allowedHosts,
        loginMode: profile.loginMode,
        loginSteps: profile.loginSteps ?? [],
        credentials: open<Credentials>(profile.credentials) ?? {},
        session: open(profile.session) ?? undefined,
      },
      recipe,
    }),
    signal: AbortSignal.timeout(150_000),
  }).catch(() => null);
  if (!r) throw new Error("The capture service isn't reachable right now.");
  if (!r.ok) throw new Error(`Capture failed: ${(await r.text()).slice(0, 400)}`);
  const d = (await r.json()) as { image: string; session: unknown; url: string; title: string; ignore: { x: number; y: number; width: number; height: number }[] };
  // Keep the signed-in session for next time.
  await prisma.captureProfile.update({ where: { id: profile.id }, data: { session: seal(d.session), sessionAt: new Date() } });
  return { png: Buffer.from(d.image, "base64"), ignore: d.ignore, url: d.url, title: d.title };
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
  return { ...img, version, ignore: shot.ignore, pageUrl: shot.url, pageTitle: shot.title };
}

export type { Recipe, Profile };
