import type { FontFallback } from "@carmia/schema";
import { collapseScales, inferColors, normalizeColor, type ColorCandidate } from "./colors.ts";
import { bundledFamily, readableFamily } from "./fonts.ts";
import { BrandKit, type BrandFont } from "./kit.ts";

interface RemoteFace {
  family: string;
  url: string;
  weight: string;
  style: "normal" | "italic";
}

interface FontCandidate {
  family: string;
  role?: "heading" | "body";
  weight?: number;
  fallback?: FontFallback;
  /** Higher is more likely the brand's choice. */
  score: number;
}

export interface LogoCandidate {
  kind: "primary" | "onDark" | "mark";
  /** A remote URL or a path inside an uploaded package. */
  src?: string;
  /** Base64 PNG (an element screenshot from the site importer). */
  png?: string;
  alt?: string;
  score: number;
}

type DraftSource = "url" | "tokens" | "css" | "skill" | "manual";

/** What an importer saw, before roles are decided. Importers only add evidence. */
export interface Draft {
  source: DraftSource;
  origin: string;
  name?: string;
  description?: string;
  colors: ColorCandidate[];
  fonts: FontCandidate[];
  /** Font files the source serves itself (site @font-face, files in a package). */
  faces: RemoteFace[];
  /** Typical corner radius in px (buttons, cards). */
  radius?: number;
  mode?: "light" | "dark";
  logos: LogoCandidate[];
  guidance: { voice: string; do: string[]; dont: string[]; imagery: string };
  notes: string[];
}

export const emptyDraft = (source: DraftSource, origin = ""): Draft => ({
  source, origin, colors: [], fonts: [], faces: [], logos: [], guidance: { voice: "", do: [], dont: [], imagery: "" }, notes: [],
});

/** Combine evidence (e.g. a skill package whose files contain CSS and token JSON). */
export function mergeDrafts(into: Draft, ...more: Draft[]): Draft {
  for (const d of more) {
    into.name ??= d.name;
    into.description ??= d.description;
    into.colors.push(...d.colors);
    into.fonts.push(...d.fonts);
    into.faces.push(...d.faces);
    into.logos.push(...d.logos);
    into.radius ??= d.radius;
    into.mode ??= d.mode;
    for (const k of ["voice", "imagery"] as const) into.guidance[k] ||= d.guidance[k];
    into.guidance.do.push(...d.guidance.do.filter((x) => !into.guidance.do.includes(x)));
    into.guidance.dont.push(...d.guidance.dont.filter((x) => !into.guidance.dont.includes(x)));
    into.notes.push(...d.notes);
  }
  return into;
}

export interface FontPlan {
  family: string;
  fallback: FontFallback;
  weight?: number;
  /** Files the source itself serves for this family (license unknown). */
  siteFaces: RemoteFace[];
}

export interface Resolved {
  kit: BrandKit;
  /** Fonts the studio still has to source (bundled / Google Fonts / site / upload). */
  fonts: { heading: FontPlan; body: FontPlan };
  /** Best logo per kind. */
  logos: LogoCandidate[];
}

const DEFAULT_PRIMARY = "#2f5bea";

function bestFont(cands: FontCandidate[], role: "heading" | "body"): FontCandidate | undefined {
  const scored = new Map<string, FontCandidate>();
  for (const c of cands) {
    const key = c.family.toLowerCase();
    const bonus = c.role === role ? 10 : c.role ? 0 : 2;
    const prev = scored.get(key);
    const score = (prev?.score ?? 0) + c.score + bonus;
    scored.set(key, { ...prev, ...c, weight: c.role === role ? c.weight ?? prev?.weight : prev?.weight ?? (role === "body" ? undefined : c.weight), score });
  }
  return [...scored.values()].sort((a, b) => b.score - a.score)[0];
}

const plan = (c: FontCandidate | undefined, faces: RemoteFace[], fallbackFamily: string): FontPlan => {
  const family = c ? bundledFamily(c.family) ?? readableFamily(c.family) : fallbackFamily;
  const raw = c?.family.toLowerCase();
  return {
    family,
    fallback: c?.fallback ?? "sans",
    weight: c?.weight,
    siteFaces: faces.filter((f) => f.family.toLowerCase() === raw || readableFamily(f.family).toLowerCase() === family.toLowerCase()),
  };
};

const shapeOf = (r: number | undefined) => (r === undefined ? undefined : r <= 3 ? "sharp" : r <= 12 ? "soft" : "round");

/**
 * Decide roles from the evidence and produce a reviewable kit, with a
 * confidence for each decision and notes on what was guessed.
 */
export function resolveDraft(d: Draft): Resolved {
  const confidence: Record<string, number> = {};
  const notes = [...d.notes];
  const inferred = inferColors(collapseScales(d.colors));

  let primary = inferred.primary?.hex;
  if (primary) confidence.primary = inferred.primary!.confidence;
  else {
    primary = DEFAULT_PRIMARY;
    confidence.primary = 0;
    notes.push("No brand color was found, so a default blue is used. Set the primary color.");
  }
  for (const r of ["secondary", "accent", "neutral"] as const) if (inferred[r]) confidence[r] = inferred[r]!.confidence;

  const heading = bestFont(d.fonts, "heading");
  const body = bestFont(d.fonts.filter((f) => f.role !== "heading" || !d.fonts.some((g) => g.role === "body")), "body") ?? heading;
  const fonts = {
    heading: plan(heading ?? body, d.faces, "Manrope Variable"),
    body: plan(body, d.faces, "Inter Variable"),
  };
  if (heading || body) {
    confidence.heading = heading?.role === "heading" ? 0.85 : 0.6;
    confidence.body = body?.role === "body" ? 0.85 : 0.6;
  } else notes.push("No fonts were found; the default type pairing is used.");

  const bg = inferred.background?.hex;
  const darkBg = bg ? parseInt(bg.slice(1, 3), 16) + parseInt(bg.slice(3, 5), 16) + parseInt(bg.slice(5, 7), 16) < 3 * 70 : false;
  const mode = d.mode ?? (darkBg ? "dark" : "light");
  if (d.mode) confidence.mode = 0.8;

  const shape = shapeOf(d.radius);
  if (shape) confidence.shape = 0.7;
  const serif = fonts.heading.fallback === "serif";
  const base = mode === "dark" ? "nocturne" : serif ? "atelier" : shape === "round" ? "grove" : "meridian";
  const motion = mode === "dark" ? "cinematic" : serif ? "calm" : shape === "round" ? "playful" : "crisp";

  const font = (p: FontPlan, role: "heading" | "body"): BrandFont => {
    const bundled = bundledFamily(p.family);
    return {
      family: bundled ?? p.family,
      fallback: p.fallback,
      ...(role === "heading" && { weight: p.weight && p.weight >= 500 ? p.weight : 700 }),
      source: bundled ? "bundled" : "system",
      faces: [],
      license: bundled ? "open" : "unknown",
      siteFiles: p.siteFaces.map((f) => ({ url: f.url, weight: f.weight, style: f.style })),
    };
  };

  const logos = (["primary", "onDark", "mark"] as const)
    .map((k) => d.logos.filter((l) => l.kind === k).sort((a, b) => b.score - a.score)[0])
    .filter((l): l is LogoCandidate => !!l);
  if (logos.length) confidence.logo = Math.min(0.9, 0.5 + logos[0]!.score / 20);
  else notes.push("No logo was found. Upload one in the kit editor.");

  const name = (d.name ?? "").trim() || "Untitled brand";
  if (d.name) confidence.name = 0.8;

  const kit = BrandKit.parse({
    name: name.slice(0, 80),
    description: (d.description ?? "").slice(0, 500),
    colors: {
      primary,
      ...(inferred.secondary && { secondary: inferred.secondary.hex }),
      ...(inferred.accent && { accent: inferred.accent.hex }),
      ...(inferred.neutral && { neutral: inferred.neutral.hex }),
      ...(inferred.heading && { heading: inferred.heading.hex }),
      palette: inferred.palette.map((p) => ({ ...p, value: normalizeColor(p.value)! })),
    },
    typography: { heading: font(fonts.heading, "heading"), body: font(fonts.body, "body") },
    ...(shape && { shape }),
    mode,
    motion,
    base,
    guidance: {
      voice: d.guidance.voice.slice(0, 4000),
      do: d.guidance.do.slice(0, 20).map((s) => s.slice(0, 400)),
      dont: d.guidance.dont.slice(0, 20).map((s) => s.slice(0, 400)),
      imagery: d.guidance.imagery.slice(0, 2000),
    },
    provenance: { source: d.source, origin: d.origin, importedAt: new Date().toISOString(), confidence, notes },
  });
  return { kit, fonts, logos };
}
