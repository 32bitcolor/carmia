import "server-only";
import { bundledFamily, type BrandFont, type FontPlan } from "@courseforge/brand";
import type { FontFace } from "@courseforge/schema";
import { randomBytes } from "node:crypto";
import { fontFormat, saveAsset } from "./assets";
import { prisma } from "./db";
import { safeFetch } from "./net";

interface GoogleFamily {
  family: string;
  category: string;
  /** Variable weight range, if the family has a wght axis. */
  wght?: [number, number];
  /** Available static styles: "400", "700i", … */
  fonts: string[];
}

const META_URL = "https://fonts.google.com/metadata/fonts";
const CSS_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"; // asks for woff2
const SUBSETS = new Set(["latin", "latin-ext"]);

// Shared across route-handler module instances (see live-docs.ts).
const g = globalThis as typeof globalThis & { __cfGoogleFonts?: { at: number; byName: Map<string, GoogleFamily> } };

/** The Google Fonts catalogue (≈2,000 families), cached for a day. */
async function catalogue(): Promise<Map<string, GoogleFamily> | null> {
  if (g.__cfGoogleFonts && Date.now() - g.__cfGoogleFonts.at < 86_400_000) return g.__cfGoogleFonts.byName;
  try {
    const res = await fetch(META_URL, { signal: AbortSignal.timeout(20_000) });
    const text = (await res.text()).replace(/^\)\]\}'\s*/, "");
    const data = JSON.parse(text) as { familyMetadataList: { family: string; category: string; axes?: { tag: string; min: number; max: number }[]; fonts: Record<string, unknown> }[] };
    const byName = new Map<string, GoogleFamily>();
    for (const f of data.familyMetadataList) {
      const w = f.axes?.find((a) => a.tag === "wght");
      byName.set(f.family.toLowerCase(), { family: f.family, category: f.category, ...(w && { wght: [w.min, w.max] as [number, number] }), fonts: Object.keys(f.fonts) });
    }
    g.__cfGoogleFonts = { at: Date.now(), byName };
    return byName;
  } catch {
    return g.__cfGoogleFonts?.byName ?? null;
  }
}

export async function findGoogleFont(family: string): Promise<GoogleFamily | null> {
  const cat = await catalogue();
  const key = family.replace(/\s+variable$/i, "").trim().toLowerCase();
  return cat?.get(key) ?? cat?.get(key.replace(/\s+(display|text|pro)$/i, "")) ?? null;
}

/** Search the catalogue by name prefix (for the kit editor's font picker). */
export async function searchGoogleFonts(q: string, limit = 12): Promise<{ family: string; category: string }[]> {
  const cat = await catalogue();
  if (!cat) return [];
  const s = q.trim().toLowerCase();
  const all = [...cat.values()];
  const hits = s ? [...all.filter((f) => f.family.toLowerCase().startsWith(s)), ...all.filter((f) => !f.family.toLowerCase().startsWith(s) && f.family.toLowerCase().includes(s))] : all.slice(0, limit);
  return hits.slice(0, limit).map((f) => ({ family: f.family, category: f.category }));
}

export const categoryFallback = (category: string): BrandFont["fallback"] => (category === "Serif" ? "serif" : category === "Monospace" ? "mono" : "sans");

async function storeFont(data: Buffer, name: string, uploaderId: string): Promise<string> {
  const fmt = fontFormat(data);
  if (!fmt) throw new Error(`${name} isn't a font file.`);
  const key = `${randomBytes(12).toString("hex")}.${fmt}`;
  await saveAsset(key, data);
  await prisma.asset.create({ data: { key, name: name.slice(0, 200), mime: `font/${fmt}`, bytes: data.length, uploaderId } });
  return `/assets/${key}`;
}

/**
 * Self-host a Google Fonts family (OFL): fetch the woff2 files for the latin
 * subsets: the variable range when there is one, else the static weights we
 * need. Italics are included for body text.
 */
export async function importGoogleFont(fam: GoogleFamily, weights: number[], italics: boolean, uploaderId: string): Promise<FontFace[]> {
  const hasItalic = fam.fonts.some((f) => f.endsWith("i"));
  let axis: string;
  if (fam.wght) {
    const range = `${fam.wght[0]}..${fam.wght[1]}`;
    axis = italics && hasItalic ? `ital,wght@0,${range};1,${range}` : `wght@${range}`;
  } else {
    const avail = fam.fonts.filter((f) => /^\d+$/.test(f)).map(Number);
    const nearest = (w: number) => avail.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), avail[0] ?? 400);
    const ws = [...new Set(weights.map(nearest))].sort((a, b) => a - b);
    const ital = italics && hasItalic ? ws.filter((w) => fam.fonts.includes(`${w}i`)).filter((w) => w <= 700) : [];
    axis = ital.length ? `ital,wght@${[...ws.map((w) => `0,${w}`), ...ital.map((w) => `1,${w}`)].join(";")}` : `wght@${ws.join(";")}`;
  }
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam.family).replace(/%20/g, "+")}:${axis}&display=swap`;
  const res = await fetch(url, { headers: { "user-agent": CSS_UA }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Google Fonts didn't return ${fam.family} (${res.status}).`);
  const css = await res.text();
  const faces: FontFace[] = [];
  for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)) {
    if (!SUBSETS.has(m[1]!)) continue;
    const block = m[2]!;
    const src = block.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
    if (!src) continue;
    const file = await fetch(src, { signal: AbortSignal.timeout(20_000) });
    if (!file.ok) continue;
    const weight = block.match(/font-weight:\s*([\d ]+);/)?.[1]?.trim() ?? "400";
    const style = /font-style:\s*italic/.test(block) ? "italic" : "normal";
    const stored = await storeFont(Buffer.from(await file.arrayBuffer()), `${fam.family} ${weight} ${style} (${m[1]})`, uploaderId);
    faces.push({ family: fam.family, src: stored, weight, style, unicodeRange: block.match(/unicode-range:\s*([^;]+);/)?.[1]?.trim() });
  }
  if (!faces.length) throw new Error(`No font files were found for ${fam.family}.`);
  return faces;
}

/** Download font files the brand's own site serves (only after someone confirms the licence). */
export async function importSiteFiles(family: string, files: BrandFont["siteFiles"], uploaderId: string): Promise<FontFace[]> {
  const faces: FontFace[] = [];
  for (const f of files.slice(0, 12)) {
    const { body } = await safeFetch(f.url, { maxBytes: 5 * 1024 * 1024 });
    faces.push({ family, src: await storeFont(body, `${family} ${f.weight} ${f.style} (site)`, uploaderId), weight: f.weight, style: f.style });
  }
  return faces;
}

/** Store font files packed in an uploaded skill package / design-system zip. */
export async function importPackagedFonts(files: { family: string; weight: string; style: "normal" | "italic"; data: Uint8Array; name: string }[], uploaderId: string): Promise<FontFace[]> {
  const faces: FontFace[] = [];
  for (const f of files.slice(0, 24)) faces.push({ family: f.family, src: await storeFont(Buffer.from(f.data), f.name, uploaderId), weight: f.weight, style: f.style });
  return faces;
}

/** Open-source stand-ins for popular commercial typefaces. */
const SUBSTITUTES: Record<string, string> = {
  "proxima nova": "Montserrat", gotham: "Montserrat", "gotham rounded": "Nunito", avenir: "Nunito Sans", "avenir next": "Nunito Sans", futura: "Jost", "futura pt": "Jost",
  circular: "DM Sans", "circular std": "DM Sans", "gt walsheim": "DM Sans", graphik: "Inter", "söhne": "Inter", sohne: "Inter", "helvetica neue": "Inter", "neue haas grotesk": "Inter",
  "sf pro": "Inter", "sf pro display": "Inter", "sf pro text": "Inter", akkurat: "Inter", calibre: "Inter", aeonik: "Manrope", euclid: "Manrope", "euclid circular a": "Manrope", "euclid circular b": "Manrope",
  gilroy: "Plus Jakarta Sans", "sofia pro": "Nunito Sans", "museo sans": "Mulish", "brandon grotesque": "Josefin Sans", apercu: "DM Sans", "basis grotesque": "Manrope", "founders grotesk": "Inter Tight",
  "tiempos": "Source Serif 4", "tiempos headline": "Source Serif 4", canela: "Fraunces", freight: "Fraunces", "freight text": "Source Serif 4", "gt super": "Fraunces", "segoe ui": "Open Sans", "frutiger": "Hind",
  "canada type gibson": "Mulish", gibson: "Mulish", "din": "Barlow", "din pro": "Barlow", "din next": "Barlow", "univers": "Inter", "myriad pro": "PT Sans", "trade gothic": "Archivo Narrow", "acumin pro": "Inter", "national": "Inter",
};

export interface SourcedFont {
  font: BrandFont;
  note?: string;
}

/**
 * Turn a planned font into a usable one:
 *   bundled → nothing to download; Google Fonts → self-hosted (OFL);
 *   otherwise (licensed/site-only) → an open stand-in, keeping the real
 *   family as `intended` and its site files for later, licence-confirmed import.
 */
export async function sourceFont(plan: FontPlan, role: "heading" | "body", uploaderId: string, extra: { faces?: FontFace[]; weights?: number[] } = {}): Promise<SourcedFont> {
  const weight = role === "heading" ? (plan.weight && plan.weight >= 500 ? plan.weight : 700) : undefined;
  const base = { fallback: plan.fallback, ...(weight && { weight }), siteFiles: [] as BrandFont["siteFiles"] };
  if (extra.faces?.length) return { font: { ...base, family: plan.family, source: "upload", faces: extra.faces, license: "confirmed" } };
  const bundled = bundledFamily(plan.family);
  if (bundled) return { font: { ...base, family: bundled, source: "bundled", faces: [], license: "open" } };
  const google = await findGoogleFont(plan.family);
  if (google) {
    const faces = await importGoogleFont(google, extra.weights ?? (role === "heading" ? [weight ?? 700] : [400, 600, 700]), role === "body", uploaderId);
    return { font: { ...base, family: google.family, fallback: categoryFallback(google.category), source: "google", faces, license: "open" } };
  }
  const siteFiles = plan.siteFaces.filter((f) => /^https:/.test(f.url)).map((f) => ({ url: f.url, weight: f.weight, style: f.style }));
  const sub = SUBSTITUTES[plan.family.toLowerCase()] ?? (plan.fallback === "serif" ? "Fraunces Variable" : plan.fallback === "mono" ? null : "Inter Variable");
  if (sub) {
    const stand = await sourceFont({ family: sub, fallback: plan.fallback, weight: plan.weight, siteFaces: [] }, role, uploaderId, { weights: extra.weights }).catch(() => null);
    if (stand)
      return {
        font: { ...stand.font, intended: plan.family, siteFiles, license: "open" },
        note: `${plan.family} isn't an open-source font, so ${stand.font.family.replace(/ Variable$/, "")} stands in for it.${siteFiles.length ? " If your organisation licenses it for embedding, import it from the website in the kit editor." : " Upload its font files in the kit editor if you have them."}`,
      };
  }
  return { font: { ...base, family: plan.family, source: "system", faces: [], license: "unknown", intended: plan.family, siteFiles }, note: `${plan.family} will only show on devices that have it installed.` };
}
