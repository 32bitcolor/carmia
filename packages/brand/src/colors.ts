import { converter, formatHex, parse } from "culori";

export type ColorRole = "primary" | "secondary" | "accent" | "neutral" | "background";

/** A color seen by an importer, with whatever evidence it has about its role. */
export interface ColorCandidate {
  value: string;
  /** Token or variable name ("color.brand.primary", "--primary"). */
  name?: string;
  /** Surrounding words (a line of a skill file, "button", "link"). */
  context?: string;
  /** Relative importance: area on screen, number of uses, … */
  weight: number;
  /** Set when the source states the role outright. */
  role?: ColorRole;
}

interface InferredColor {
  hex: string;
  confidence: number;
  /** Why this color got the role, for the review UI. */
  reason: string;
}

interface InferredColors {
  primary?: InferredColor;
  secondary?: InferredColor;
  accent?: InferredColor;
  neutral?: InferredColor;
  /** A color the source names for headings; near-black counts as the usual one and is left out. */
  heading?: InferredColor;
  background?: InferredColor;
  /** Every distinct color, most important first, with a readable name. */
  palette: { name: string; value: string; role?: string }[];
}

const toOklch = converter("oklch");
const toOklab = converter("oklab");

/** Parse any CSS color (plus bare shadcn "222 47% 11%" triplets) into an opaque hex. */
export function normalizeColor(input: string): string | null {
  let s = input.trim().replace(/!important$/, "").trim();
  if (/^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%(\s*\/\s*[\d.]+%?)?$/.test(s)) s = `hsl(${s})`; // shadcn
  if (/^[\d.]+%?\s+[\d.]+\s+[\d.]+(deg)?$/.test(s) && !s.startsWith("#")) s = `oklch(${s})`; // tailwind v4 bare oklch
  if (/^[0-9a-f]{6}$|^[0-9a-f]{3}$/i.test(s)) s = `#${s}`;
  const c = parse(s);
  if (!c) return null;
  if (c.alpha !== undefined && c.alpha < 0.6) return null;
  return formatHex({ ...c, alpha: undefined });
}

const lch = (hex: string) => {
  const o = toOklch(parse(hex)!);
  return { l: o.l ?? 0, c: o.c ?? 0, h: Number.isFinite(o.h) ? (o.h as number) : 0 };
};
/** Perceptual distance (OKLab ΔE). */
export function distance(a: string, b: string): number {
  const A = toOklab(parse(a)!);
  const B = toOklab(parse(b)!);
  return Math.hypot(A.l - B.l, A.a - B.a, A.b - B.b);
}
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

const WORDS: Record<ColorRole, RegExp> = {
  primary: /\b(primary|brand|main|cta|action|button)\b/,
  secondary: /\b(secondary)\b/,
  accent: /\b(accent|highlight|tertiary|pop|emphasis)\b/,
  neutral: /\b(neutral|gr[ae]y|slate|stone|zinc|charcoal|ink|text|foreground|fg|body|dark|black|heading)\b/,
  background: /\b(background|bg|surface|paper|canvas|cream|ivory|light|white|base)\b/,
};
// Names that look like a role word but aren't ("on-primary" is text *on* the primary).
const NOT_THE_COLOR = /\b(on|text-on|contrast|inverse|foreground-on|hover|active|pressed|disabled|muted|subtle|border|ring|shadow|outline)\b[- ]?(primary|brand|accent|secondary)?/;

/** A token that names the color of headings ("color.brand.heading", "--heading"). */
const HEADING = /\bheadings?\s*$/;

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_./:[\]{}()$*`#]+/g, " ")
    .toLowerCase();

/** Classify how a color looks: chromatic enough to be a brand color? near white/black? */
const looks = (hex: string) => {
  const { l, c } = lch(hex);
  return { chromatic: c >= 0.045, nearWhite: l > 0.95 && c < 0.03, nearBlack: l < 0.16, l, c };
};

interface Pooled {
  hex: string;
  weight: number;
  names: string[];
  contexts: string[];
  roles: Set<ColorRole>;
}

/** Merge near-duplicates (ΔE < 0.02), summing their evidence. */
function pool(cands: ColorCandidate[]): Pooled[] {
  const out: Pooled[] = [];
  for (const c of cands) {
    const hex = normalizeColor(c.value);
    if (!hex) continue;
    const hit = out.find((p) => distance(p.hex, hex) < 0.02);
    const p = hit ?? { hex, weight: 0, names: [], contexts: [], roles: new Set<ColorRole>() };
    if (!hit) out.push(p);
    p.weight += c.weight;
    if (c.name) p.names.push(c.name);
    if (c.context) p.contexts.push(c.context);
    if (c.role) p.roles.add(c.role);
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** Does any name (strongly) or context line (weakly) say this color plays `role`? */
function says(p: Pooled, role: ColorRole): number {
  if (p.roles.has(role)) return 3;
  let named = 0;
  for (const n of p.names) {
    const w = words(n);
    if (!WORDS[role].test(w) || (role !== "neutral" && NOT_THE_COLOR.test(w))) continue;
    // "brand.secondary" names the secondary color, not the primary.
    if (role === "primary" && !/\bprimary\b/.test(w) && (HEADING.test(w) || WORDS.secondary.test(w) || WORDS.accent.test(w))) continue;
    named = Math.max(named, role === "primary" && /\bprimary\b/.test(w) ? 2.5 : 2);
  }
  if (named) return named;
  return p.contexts.some((c) => WORDS[role].test(words(c))) ? 1 : 0;
}

const label = (p: Pooled) => {
  const n = p.names[0];
  if (n) return n.replace(/^--/, "").replace(/^(color|colors|colour)[.-]/i, ""); // other brands' token names may use UK "colour"
  const { l, c, h } = lch(p.hex);
  if (c < 0.03) return l > 0.9 ? "Light" : l < 0.3 ? "Dark" : "Gray";
  const names: [number, string][] = [[20, "Red"], [50, "Orange"], [95, "Yellow"], [140, "Green"], [190, "Teal"], [235, "Cyan"], [270, "Blue"], [305, "Violet"], [345, "Pink"], [360, "Red"]];
  const hue = names.find(([max]) => h <= max)![1];
  return l < 0.42 ? `Deep ${hue.toLowerCase()}` : l > 0.85 ? `Pale ${hue.toLowerCase()}` : hue;
};

/**
 * Assign brand roles to a bag of colors. Explicit roles win, then names
 * ("--brand-primary"), then context ("button", a line saying "accent"), then
 * prominence among chromatic colors. Leaves a role empty rather than guess
 * wildly; the theme engine derives what's missing.
 */
export function inferColors(cands: ColorCandidate[]): InferredColors {
  const pooled = pool(cands);
  const used = new Set<Pooled>();
  const total = pooled.reduce((s, p) => s + p.weight, 0) || 1;

  const pick = (role: ColorRole, eligible: (p: Pooled) => boolean, fallback: ((p: Pooled) => boolean) | null): InferredColor | undefined => {
    const free = pooled.filter((p) => !used.has(p) && eligible(p));
    // Evidence first (stated > named > described), prominence breaks ties and outweighs weak hints.
    let best: Pooled | undefined;
    let strength = 0;
    let bestScore = 0;
    for (const p of free) {
      const s = says(p, role);
      if (!s) continue;
      const score = s + (p.weight / total) * 4;
      if (score > bestScore) (best = p), (strength = s), (bestScore = score);
    }
    let reason = "";
    if (best) reason = strength === 3 ? "stated by the source" : strength >= 2 ? `named “${best.names[0]}”` : `described as ${role}`;
    else if (fallback) {
      best = free.find(fallback);
      if (best) reason = "most prominent remaining color";
    }
    if (!best) return undefined;
    used.add(best);
    const share = best.weight / total;
    const confidence = strength === 3 ? 0.95 : strength >= 2 ? 0.88 : strength === 1 ? 0.75 : Math.min(0.7, 0.4 + share);
    return { hex: best.hex, confidence: +confidence.toFixed(2), reason };
  };

  const brandish = (p: Pooled) => {
    const k = looks(p.hex);
    return k.chromatic && !k.nearWhite;
  };
  const primary = pick("primary", brandish, brandish) ?? pick("primary", (p) => !looks(p.hex).nearWhite, (p) => looks(p.hex).l < 0.5);
  // A second brand color must differ in hue, or be a much darker/lighter color that is still
  // saturated: pale tints and washes of the primary are UI backgrounds, not brand colors.
  const distinct = (p: Pooled) => {
    const a = lch(p.hex);
    if (a.l > 0.86 && a.c < 0.09 && !p.roles.size && !p.names.length) return false;
    if (!primary) return true;
    const b = lch(primary.hex);
    if (hueGap(a.h, b.h) > 18) return true;
    return Math.abs(a.l - b.l) > 0.18 && a.c > 0.06 && a.l < 0.78;
  };
  const solid = (p: Pooled) => distinct(p) && looks(p.hex).chromatic;
  const secondary = pick("secondary", (p) => brandish(p) && distinct(p), (p) => solid(p) && p.weight / total > 0.04);
  const accent = pick("accent", (p) => brandish(p) && distinct(p), (p) => solid(p) && p.weight / total > 0.03 && (!secondary || distance(p.hex, secondary.hex) > 0.08));
  // Pure black/white say nothing about a brand's gray tint; prefer a tinted gray when there is one.
  const tinted = (p: Pooled) => looks(p.hex).c < 0.07 && !looks(p.hex).nearWhite && !(looks(p.hex).c < 0.006 && (looks(p.hex).l < 0.2 || looks(p.hex).l > 0.9));
  const midTone = (p: Pooled) => tinted(p) && looks(p.hex).l > 0.2 && looks(p.hex).l < 0.8;
  const neutral =
    pick("neutral", midTone, midTone) ?? pick("neutral", tinted, (p) => tinted(p) && looks(p.hex).l < 0.75) ?? pick("neutral", (p) => looks(p.hex).c < 0.07 && !looks(p.hex).nearWhite, null);
  const background = pick("background", (p) => looks(p.hex).l > 0.85 || looks(p.hex).l < 0.25, null);

  const named = cands.find((c) => c.name && HEADING.test(words(c.name)) && !NOT_THE_COLOR.test(words(c.name)) && normalizeColor(c.value) && looks(normalizeColor(c.value)!).chromatic);
  const heading = named && { hex: normalizeColor(named.value)!, confidence: 0.88, reason: `named “${named.name}”` };

  const roleOf = new Map<string, string>();
  for (const [r, v] of Object.entries({ primary, secondary, accent, neutral, background })) if (v) roleOf.set(v.hex, r);
  const palette = pooled.slice(0, 24).map((p) => ({ name: label(p), value: p.hex, ...(roleOf.has(p.hex) && { role: roleOf.get(p.hex) }) }));
  return { primary, secondary, accent, neutral, heading, background, palette };
}

/**
 * Collapse tonal scales ("blue-50 … blue-900", "primary.500") to one
 * representative per scale (the DEFAULT/base tone, else the tone nearest 600),
 * so a 10-step palette counts as one brand color, not ten.
 */
export function collapseScales(cands: ColorCandidate[]): ColorCandidate[] {
  const groups = new Map<string, { tone: number; c: ColorCandidate }[]>();
  const rest: ColorCandidate[] = [];
  for (const c of cands) {
    const m = c.name?.match(/^(.*?)[-_./ ]?(50|[1-9]00|950|default|base|main)$/i);
    if (!m || !m[1]) {
      rest.push(c);
      continue;
    }
    const tone = /^\d+$/.test(m[2]!) ? Number(m[2]) : 600;
    const key = m[1].toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), { tone, c }]);
  }
  // A bare "brand" next to "brand-500…" is that scale's DEFAULT.
  for (let i = rest.length - 1; i >= 0; i--) {
    const key = rest[i]!.name?.toLowerCase();
    if (key && groups.has(key)) {
      groups.get(key)!.push({ tone: 600, c: { ...rest[i]!, name: `${key}-default` } });
      rest.splice(i, 1);
    }
  }
  for (const [key, items] of groups) {
    if (items.length === 1) {
      rest.push(items[0]!.c);
      continue;
    }
    const explicit = items.find((i) => /default|base|main$/i.test(i.c.name!));
    const rep = explicit ?? items.reduce((a, b) => (Math.abs(b.tone - 600) < Math.abs(a.tone - 600) ? b : a));
    rest.push({ ...rep.c, name: key, weight: items.reduce((s, i) => s + i.c.weight, 0) });
  }
  return rest;
}
