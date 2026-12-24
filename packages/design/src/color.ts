import { clampChroma, converter, formatHex, parse, wcagContrast } from "culori";

export interface Oklch {
  mode: "oklch";
  l: number;
  c: number;
  h: number;
}

const toOklchRaw = converter("oklch");

export function toOklch(input: string): Oklch {
  const parsed = parse(input);
  if (!parsed) throw new Error(`Invalid color: ${input}`);
  const o = toOklchRaw(parsed);
  return { mode: "oklch", l: o.l ?? 0, c: o.c ?? 0, h: Number.isFinite(o.h) ? (o.h as number) : 0 };
}

/** Map an OKLCH color into sRGB by reducing chroma only (hue and lightness preserved). */
export function toHex(c: Oklch): string {
  const l = Math.min(1, Math.max(0, c.l));
  return formatHex(clampChroma({ ...c, l, c: Math.max(0, c.c) }, "oklch"));
}

export function contrast(a: string, b: string): number {
  return wcagContrast(a, b);
}

export const TONES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
type Tone = (typeof TONES)[number];
export type Palette = Record<Tone, string>;

// Perceptually even lightness steps, and a chroma envelope that peaks mid-palette.
const TONE_L: Record<Tone, number> = {
  50: 0.977, 100: 0.952, 200: 0.9, 300: 0.83, 400: 0.74, 500: 0.645,
  600: 0.555, 700: 0.47, 800: 0.39, 900: 0.31, 950: 0.235,
};
const TONE_C: Record<Tone, number> = {
  50: 0.12, 100: 0.22, 200: 0.4, 300: 0.62, 400: 0.85, 500: 1,
  600: 1, 700: 0.92, 800: 0.8, 900: 0.66, 950: 0.52,
};

export function palette(source: Oklch, chromaOverride?: number): Palette {
  const peak = chromaOverride ?? Math.max(source.c, 0.02);
  const out = {} as Palette;
  for (const t of TONES) out[t] = toHex({ mode: "oklch", l: TONE_L[t], c: peak * TONE_C[t], h: source.h });
  return out;
}

interface SolveResult {
  hex: string;
  adjusted: boolean;
}

/**
 * Return `color` (as hex) if it reaches `min` contrast against `bg`; otherwise
 * move its lightness only, in whichever direction can reach `min`, to the
 * closest lightness that does. Hue and chroma intent are kept.
 */
export function solve(color: Oklch | string, bg: string, min: number): SolveResult {
  const c = typeof color === "string" ? toOklch(color) : color;
  const hex = toHex(c);
  if (contrast(hex, bg) >= min) return { hex, adjusted: false };

  const at = (l: number) => toHex({ ...c, l });
  const canDarken = contrast(at(0), bg) >= min;
  const canLighten = contrast(at(1), bg) >= min;
  // Prefer the direction that needs the smaller change.
  let dir: "darker" | "lighter";
  if (canDarken && canLighten) dir = toOklch(bg).l > 0.6 ? "darker" : "lighter";
  else if (canDarken) dir = "darker";
  else if (canLighten) dir = "lighter";
  else return { hex: contrast("#000000", bg) > contrast("#ffffff", bg) ? "#000000" : "#ffffff", adjusted: true };

  // Bisection between the original lightness (fails) and the extreme (passes).
  let fail = c.l;
  let pass = dir === "darker" ? 0 : 1;
  for (let i = 0; i < 24; i++) {
    const mid = (fail + pass) / 2;
    if (contrast(at(mid), bg) >= min) pass = mid;
    else fail = mid;
  }
  return { hex: at(pass), adjusted: true };
}

/** Pick near-white or near-black (tinted with `hue`) for text on a filled color. */
export function onColor(fill: string, hue: number, min = 4.5): string {
  const light = toHex({ mode: "oklch", l: 0.99, c: 0.005, h: hue });
  const dark = toHex({ mode: "oklch", l: 0.2, c: 0.02, h: hue });
  const cl = contrast(light, fill);
  const cd = contrast(dark, fill);
  if (cl >= min && cl >= cd * 0.85) return light; // prefer white text on mid-tones when it passes
  if (cd >= min) return dark;
  return cl > cd ? "#ffffff" : "#000000";
}

const toOklab = converter("oklab");

/** Mix two colors in OKLab (straight-line, so no hue drift through unrelated hues). */
export function mix(a: string, b: string, t: number): string {
  const A = toOklab(parse(a)!);
  const B = toOklab(parse(b)!);
  return formatHex(
    clampChroma({ mode: "oklab", l: A.l + (B.l - A.l) * t, a: A.a + (B.a - A.a) * t, b: A.b + (B.b - A.b) * t }, "oklch"),
  );
}

const oklab = converter("oklab");
/** How different two colors look: 0 is the same, about 0.02 is just visible side by side. */
export function difference(a: string, b: string): number {
  const [x, y] = [oklab(a)!, oklab(b)!];
  return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
}
