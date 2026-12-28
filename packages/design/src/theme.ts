import { textColors } from "@carmia/schema/text-style";
import type { Surface, ThemeSettings } from "@carmia/schema";
import { contrast, mix, onColor, palette, solve, toHex, toOklch, type Oklch, type Palette } from "./color.ts";
import { MOTION, type MotionTokens } from "./motion-tokens.ts";
import { FALLBACKS, PRESETS, type FontSpec, type Shape, type ThemePreset } from "./presets.ts";
import type { FontFace } from "@carmia/schema";

export const SURFACES: Surface[] = ["page", "subtle", "raised", "brand", "brand-tint", "inverse"];

export interface SurfaceTokens {
  bg: string;
  fg: string;
  fgHeading: string;
  /** Bold words, labels and table headers, when headings have a color of their own (otherwise they share fgHeading). */
  fgStrong?: string;
  fgMuted: string;
  /** Decorative lines: card edges, dividers. Too light to mark a control. */
  border: string;
  /** Outline or track of a control (text box, answer circle, switch): 3:1 on this surface and on its hover wash (WCAG 1.4.11). */
  control: string;
  /** Interactive color (links, icons, controls) legible on this surface. */
  accent: string;
  /** Solid fill for primary buttons / selected states on this surface. */
  fill: string;
  /** Text on `fill`. */
  fillFg: string;
  /** Hover wash. */
  hover: string;
  focus: string;
  success: string;
  danger: string;
  warning: string;
  info: string;
  /** Soft background for feedback panels. */
  successBg: string;
  dangerBg: string;
}

export interface ThemeTokens {
  id: string;
  mode: "light" | "dark";
  preset: ThemePreset;
  palettes: { primary: Palette; secondary: Palette; accent: Palette; neutral: Palette };
  surfaces: Record<Surface, SurfaceTokens>;
  /** Surfaces for custom block background colors (by lower-case #rrggbb). */
  custom: Record<string, SurfaceTokens>;
  /**
   * Author accent colors (button, divider, marker colors), by lower-case #rrggbb: the fill
   * as chosen, its text color, and a line/icon color per surface that keeps 3:1 there.
   */
  accents: Record<string, { fill: string; fillFg: string; line: Record<string, string> }>;
  /** Colors given to words, by color then surface: readable there. (Absent in packages made before this.) */
  inks?: Record<string, Record<string, string>>;
  /** `ui`: buttons, menus and labels (absent: the body font). */
  fonts: { heading: FontSpec; body: FontSpec; ui?: FontSpec; mono: string; faces: FontFace[] };
  shape: Shape;
  radius: { sm: number; md: number; lg: number };
  headingScale: number;
  /** Text sizes (ThemeSettings.textSize). */
  textSize: "standard" | "compact" | "large";
  cardStyle: ThemePreset["cardStyle"];
  shadow: { 1: string; 2: string; 3: string };
  motion: MotionTokens;
  /** Every place the solver had to move a color to meet contrast. */
  adjustments: string[];
}

/** The quietest step from the surface toward its text color that still marks a control, there and on the hover wash. */
function controlLine(bg: string, hover: string, fg: string): string {
  for (let t = 0.3; t < 1; t += 0.02) {
    const c = mix(bg, fg, t);
    if (contrast(c, bg) >= 3.1 && contrast(c, hover) >= 3.1) return c;
  }
  return fg;
}

const RADIUS: Record<Shape, ThemeTokens["radius"]> = {
  sharp: { sm: 2, md: 4, lg: 6 },
  soft: { sm: 6, md: 10, lg: 16 },
  round: { sm: 10, md: 18, lg: 28 },
};

/** True when `hex` is a light color (so the surface behind it is dark). */
const isLight = (hex: string) => contrast(hex, "#000000") > contrast(hex, "#ffffff");

const SEMANTIC_HUES = { success: 150, danger: 25, warning: 70, info: 245 } as const;

const HEX6 = /^#[0-9a-f]{6}$/i;
/** Prefix marking an accent color (not a background) in the list courseBackgrounds returns. */
const ACCENT_PREFIX = "accent:";
/** …and a color given to words, which needs text contrast wherever they sit. */
const INK_PREFIX = "ink:";

/**
 * The custom colors a course uses, for resolveTheme: block backgrounds (block style `background`,
 * a note's color) as plain #rrggbb, and accent colors (button, continue, divider and marker
 * colors, and highlighted words) as "accent:#rrggbb", and the color of words as "ink:#rrggbb".
 */
export function courseBackgrounds(course: { lessons?: { blocks?: { style?: { background?: string }; content?: unknown; type?: string }[] }[]; lessonHeader?: { surface?: string; color?: string } }): string[] {
  const seen = new Set<string>();
  for (const l of course.lessons ?? [])
    for (const b of l.blocks ?? []) {
      const c = (b.content ?? {}) as Record<string, unknown>;
      // Colors words sit on: a table's header, a code snippet, the wash over a picture.
      const under = b.type === "table" ? c.headerColor : b.type === "code-snippet" ? c.background : b.type === "image" ? c.overlayColor : undefined;
      if (typeof under === "string" && HEX6.test(under)) seen.add(under.toLowerCase());
      const color = typeof c.color === "string" && HEX6.test(c.color) ? c.color.toLowerCase() : undefined;
      if (color) seen.add(b.type === "note" ? color : ACCENT_PREFIX + color);
      for (const x of [c.markerColor, c.iconColor]) if (typeof x === "string" && HEX6.test(x)) seen.add(ACCENT_PREFIX + x.toLowerCase());
    }
  const text = textColors(JSON.stringify(course));
  for (const c of text.ink) seen.add(INK_PREFIX + c);
  for (const c of text.highlight) seen.add(ACCENT_PREFIX + c);
  // Lesson headers: "black" and a custom color are solved like any custom background.
  const h = course.lessonHeader;
  if (h?.surface === "black") seen.add("#000000");
  if (h?.surface === "custom" && h.color && /^#[0-9a-f]{6}$/i.test(h.color)) seen.add(h.color.toLowerCase());
  for (const l of course.lessons ?? []) for (const b of l.blocks ?? []) if (b.style?.background && /^#[0-9a-f]{6}$/i.test(b.style.background)) seen.add(b.style.background.toLowerCase());
  return [...seen];
}

export function resolveTheme(settings: Partial<ThemeSettings> = {}, backgrounds: string[] = []): ThemeTokens {
  const preset = PRESETS[settings.preset ?? "meridian"] ?? PRESETS.meridian!;
  const brand = settings.brand ?? {};
  const mode = settings.mode ?? preset.mode;
  const adjustments: string[] = [];

  const primary = toOklch(brand.primary ?? preset.primary);
  const secondary = toOklch(brand.secondary ?? preset.secondary ?? toHex({ ...primary, h: (primary.h + 30) % 360 }));
  const accent = toOklch(brand.accent ?? preset.accent ?? toHex({ ...primary, h: (primary.h + 180) % 360 }));
  // Grays are tinted towards the brand's neutral if it has one, else towards the primary hue.
  const neutralIn = brand.neutral ? toOklch(brand.neutral) : null;
  const tintH = neutralIn && neutralIn.c > 0.004 ? neutralIn.h : primary.h;
  const neutralTint = neutralIn ? Math.min(Math.max(neutralIn.c, 0.002), 0.035) : preset.neutralTint;
  const neutralSrc: Oklch = { mode: "oklch", l: 0.6, c: neutralTint, h: tintH };

  const palettes = {
    primary: palette(primary),
    secondary: palette(secondary),
    accent: palette(accent),
    neutral: palette(neutralSrc, neutralTint),
  };
  const brandHex = toHex(primary);
  const headingColor = brand.headingColor ? toHex(toOklch(brand.headingColor)) : undefined;
  const N = palettes.neutral;
  const P = palettes.primary;

  // Text on the theme color: auto lets the solver choose; light or dark asks for
  // white or near-black text, and the brand band's color moves (lightness only) until that text passes AA.
  const pref = brand.contrast && brand.contrast !== "auto" ? brand.contrast : null;
  const prefText = pref === "light" ? toHex({ mode: "oklch", l: 0.99, c: 0.005, h: primary.h }) : pref === "dark" ? toHex({ mode: "oklch", l: 0.2, c: 0.02, h: primary.h }) : null;

  const track = (label: string, r: { hex: string; adjusted: boolean }) => {
    if (r.adjusted) adjustments.push(label);
    return r.hex;
  };

  const build = (name: string, bg: string, opts: { dark: boolean; accentSeed: Oklch | string; fill?: string }): SurfaceTokens => {
    const { dark } = opts;
    const tint = tintH;
    const fgSeed = dark ? toHex({ mode: "oklch", l: 0.93, c: 0.01, h: tint }) : toHex({ mode: "oklch", l: 0.27, c: 0.02, h: tint });
    const headSeed = dark ? toHex({ mode: "oklch", l: 0.985, c: 0.006, h: tint }) : toHex({ mode: "oklch", l: 0.2, c: 0.025, h: tint });
    const mutedSeed = dark ? toHex({ mode: "oklch", l: 0.76, c: 0.015, h: tint }) : toHex({ mode: "oklch", l: 0.48, c: 0.018, h: tint });
    const fg = track(`${name}.fg`, solve(fgSeed, bg, 7));
    const strong = solve(headSeed, bg, 7);
    // The brand's heading color: exactly where it reads, darkened where a light background needs it. On a dark
    // background a color too dark to read gives way to the usual light heading, and so does the theme color's own band.
    const own = headingColor && name !== "brand" ? headingColor : undefined;
    const reads = !!own && contrast(own, bg) >= 4.5;
    const fgHeading = track(`${name}.fgHeading`, !own ? strong : reads ? { hex: own, adjusted: false } : { hex: dark ? strong.hex : solve(own, bg, 4.5).hex, adjusted: true });
    const fgMuted = track(`${name}.fgMuted`, solve(mutedSeed, bg, 4.5));
    const accentHex = track(`${name}.accent`, solve(opts.accentSeed, bg, 4.5));
    const fill = opts.fill ?? accentHex;
    // The author's text-on-color choice wins wherever it reads (AA); elsewhere the solver picks.
    const fillFg = prefText && contrast(prefText, fill) >= 4.5 ? prefText : onColor(fill, tint);
    const sem = (h: number, min: number) =>
      solve({ mode: "oklch", l: dark ? 0.78 : 0.5, c: 0.15, h }, bg, min).hex;
    // Built directly at the semantic hue: mixing with a tinted bg in OKLCH would drift the hue.
    const bgL = toOklch(bg).l;
    const hover = mix(bg, accentHex, dark ? 0.14 : 0.07);
    const semBg = (h: number) => toHex({ mode: "oklch", l: dark ? Math.min(bgL + 0.08, 0.32) : Math.max(bgL - 0.04, 0.93), c: dark ? 0.05 : 0.045, h });
    return {
      bg,
      fg,
      fgHeading,
      ...(headingColor && { fgStrong: strong.hex }),
      fgMuted,
      border: mix(bg, fg, dark ? 0.2 : 0.13),
      control: controlLine(bg, hover, fg),
      accent: accentHex,
      fill,
      fillFg,
      hover,
      focus: track(`${name}.focus`, solve(opts.accentSeed, bg, 3)),
      success: sem(SEMANTIC_HUES.success, 4.5),
      danger: sem(SEMANTIC_HUES.danger, 4.5),
      warning: sem(SEMANTIC_HUES.warning, 4.5),
      info: sem(SEMANTIC_HUES.info, 4.5),
      successBg: semBg(SEMANTIC_HUES.success),
      dangerBg: semBg(SEMANTIC_HUES.danger),
    };
  };

  let surfaces: Record<Surface, SurfaceTokens>;
  if (mode === "light") {
    const page = toHex({ mode: "oklch", l: 0.993, c: Math.min(0.003, neutralTint * 0.4), h: tintH });
    const brandFg = prefText ?? onColor(brandHex, primary.h);
    const brandBg = prefText ? track("brand.bg", solve(brandHex, prefText, 4.5)) : brandHex;
    // Buttons keep the exact brand color when its label passes AA and the button stands out (3:1).
    const brandFill = (bg: string) => (contrast(brandFg, brandBg) >= 4.5 && contrast(brandBg, bg) >= 3 ? brandBg : undefined);
    surfaces = {
      page: build("page", page, { dark: false, accentSeed: primary, fill: brandFill(page) }),
      subtle: build("subtle", N[100], { dark: false, accentSeed: primary, fill: brandFill(N[100]) }),
      raised: build("raised", "#ffffff", { dark: false, accentSeed: primary, fill: brandFill("#ffffff") }),
      brand: build("brand", brandBg, { dark: isLight(brandFg), accentSeed: brandFg, fill: brandFg }),
      "brand-tint": build("brand-tint", P[100], { dark: false, accentSeed: toOklch(P[700]) }),
      inverse: build("inverse", N[950], { dark: true, accentSeed: toOklch(P[300]) }),
    };
  } else {
    const page = toHex({ mode: "oklch", l: 0.165, c: Math.min(0.03, neutralTint * 1.4), h: tintH });
    const raised = toHex({ mode: "oklch", l: 0.215, c: Math.min(0.035, neutralTint * 1.6), h: tintH });
    const subtle = toHex({ mode: "oklch", l: 0.195, c: Math.min(0.03, neutralTint * 1.5), h: tintH });
    const brandSeed = toHex({ ...primary, l: Math.min(primary.l, 0.52) });
    const brandFg = prefText ?? onColor(brandSeed, primary.h);
    const brandBg = prefText ? track("brand.bg", solve(pref === "dark" ? brandHex : brandSeed, prefText, 4.5)) : brandSeed;
    surfaces = {
      page: build("page", page, { dark: true, accentSeed: toOklch(P[300]), fill: P[400] }),
      subtle: build("subtle", subtle, { dark: true, accentSeed: toOklch(P[300]), fill: P[400] }),
      raised: build("raised", raised, { dark: true, accentSeed: toOklch(P[300]), fill: P[400] }),
      brand: build("brand", brandBg, { dark: isLight(brandFg), accentSeed: brandFg, fill: brandFg }),
      "brand-tint": build("brand-tint", toHex({ ...primary, l: 0.26, c: Math.min(primary.c, 0.07) }), { dark: true, accentSeed: toOklch(P[200]), fill: P[300] }),
      inverse: build("inverse", N[50], { dark: false, accentSeed: toOklch(P[700]) }),
    };
  }

  // Custom colors get the same treatment as the built-in surfaces: dark ones get light
  // text and a light accent, light ones the brand color where it passes.
  const custom: Record<string, SurfaceTokens> = {};
  const accentHexes: string[] = [];
  for (const raw of backgrounds) {
    if (raw.startsWith(ACCENT_PREFIX)) {
      accentHexes.push(raw.slice(ACCENT_PREFIX.length).toLowerCase());
      continue;
    }
    const bg = raw.toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(bg) || custom[bg]) continue;
    const dark = contrast(bg, "#ffffff") > contrast(bg, "#000000");
    const fill = !dark && contrast(onColor(brandHex, primary.h), brandHex) >= 4.5 && contrast(brandHex, bg) >= 3 ? brandHex : undefined;
    custom[bg] = build(`bg${bg}`, bg, { dark, accentSeed: dark ? toOklch(P[300]) : primary, fill });
  }

  // Accent colors keep the author's fill (text on it is solved); lines and icons drawn in the
  // color straight on a surface are nudged to 3:1 against that surface (WCAG 1.4.11).
  const accents: ThemeTokens["accents"] = {};
  for (const hex of accentHexes) {
    if (!HEX6.test(hex) || accents[hex]) continue;
    const line: Record<string, string> = {};
    for (const [name, t] of [...Object.entries(surfaces), ...Object.entries(custom).map(([k, v]) => [`bg${k}`, v] as const)]) line[name] = solve(hex, t.bg, 3).hex;
    accents[hex] = { fill: hex, fillFg: onColor(hex, toOklch(hex).h ?? 0), line };
  }
  // Colored words: the author's color, moved only as far as reading it on each surface takes (4.5:1).
  const inks: ThemeTokens["inks"] = {};
  for (const hex of backgrounds.filter((b) => b.startsWith(INK_PREFIX)).map((b) => b.slice(INK_PREFIX.length))) {
    if (!HEX6.test(hex) || inks[hex]) continue;
    inks[hex] = Object.fromEntries([...Object.entries(surfaces), ...Object.entries(custom).map(([k, v]) => [`bg${k}`, v] as const)].map(([name, t]) => [name, solve(hex, t.bg, 4.5).hex]));
  }

  const shape = brand.shape ?? preset.shape;
  const sh = primary.h;
  const a = mode === "dark" ? 2.4 : 1;
  const shadow = {
    1: `0 1px 2px oklch(0.25 0.02 ${sh} / ${0.06 * a}), 0 2px 8px oklch(0.25 0.02 ${sh} / ${0.05 * a})`,
    2: `0 1px 3px oklch(0.25 0.02 ${sh} / ${0.07 * a}), 0 10px 28px -6px oklch(0.25 0.03 ${sh} / ${0.12 * a})`,
    3: `0 2px 6px oklch(0.25 0.02 ${sh} / ${0.08 * a}), 0 24px 60px -12px oklch(0.25 0.04 ${sh} / ${0.22 * a})`,
  };

  const heading: FontSpec = {
    ...(brand.headingFont && brand.headingFont !== preset.heading.family ? { family: brand.headingFont, fallback: preset.heading.fallback, headingWeight: 700 } : preset.heading),
    ...(brand.headingFallback && { fallback: FALLBACKS[brand.headingFallback] }),
    ...(brand.headingWeight && { headingWeight: brand.headingWeight }),
  };
  const body: FontSpec = {
    ...(brand.bodyFont && brand.bodyFont !== preset.body.family ? { family: brand.bodyFont, fallback: preset.body.fallback } : preset.body),
    ...(brand.bodyFallback && { fallback: FALLBACKS[brand.bodyFallback] }),
  };

  return {
    id: preset.id,
    mode,
    preset,
    palettes,
    surfaces,
    custom,
    accents,
    inks,
    fonts: { heading, body, ...(brand.uiFont && { ui: { family: brand.uiFont, fallback: brand.uiFallback ? FALLBACKS[brand.uiFallback] : body.fallback } }), mono: 'ui-monospace, "JetBrains Mono", "SFMono-Regular", Menlo, monospace', faces: [...(settings.fonts ?? []), ...(settings.textFonts ?? []).filter((f) => !settings.fonts?.some((x) => x.src === f.src))] },
    shape,
    radius: RADIUS[shape],
    headingScale: preset.headingScale,
    textSize: settings.textSize ?? "standard",
    cardStyle: preset.cardStyle,
    shadow,
    motion: MOTION[settings.motion ?? preset.motion],
    adjustments,
  };
}
