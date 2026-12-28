import { contrast } from "./color.ts";
import type { FontFace, Surface } from "@carmia/schema";
import { chartSeries } from "./series.ts";
import { SURFACES, type SurfaceTokens, type ThemeTokens } from "./theme.ts";

const MIN_VW = 360;
const MAX_VW = 1280;

/** Fluid size between two viewport widths, as a CSS clamp(). */
export function fluid(minPx: number, maxPx: number): string {
  const slope = (maxPx - minPx) / (MAX_VW - MIN_VW);
  const intercept = minPx - slope * MIN_VW;
  const r = (n: number) => +n.toFixed(4);
  return `clamp(${r(minPx / 16)}rem, ${r(intercept / 16)}rem + ${r(slope * 100)}vw, ${r(maxPx / 16)}rem)`;
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

function surfaceVars(t: SurfaceTokens): string {
  return Object.entries(t)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `--cf-${kebab(k)}:${v};`)
    .join("");
}

const FORMATS: Record<string, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };
/** A quoted CSS string that can't break out of its declaration (or the <style> element). */
const cssString = (s: string) => `"${s.replace(/["\\\n\r<>{};]/g, "")}"`;

/** One self-hosted font file as an @font-face rule (the URL stays relative, so exports work offline). */
export function fontFaceCss(f: FontFace): string {
  const ext = f.src.split(/[?#]/)[0]!.split(".").pop()!.toLowerCase();
  const format = FORMATS[ext] ? ` format("${FORMATS[ext]}")` : "";
  const weight = /^\d{3}( \d{3})?$/.test(f.weight) ? f.weight : "400";
  return `@font-face{font-family:${cssString(f.family)};src:url(${cssString(f.src)})${format};font-weight:${weight};font-style:${f.style === "italic" ? "italic" : "normal"};${f.unicodeRange && /^[U+0-9A-Fa-f?, -]+$/.test(f.unicodeRange) ? `unicode-range:${f.unicodeRange};` : ""}font-display:swap}`;
}

/** How opaque a wash of `bg` must be for words in `fg` to read (4.5:1) over any picture, worst case included. */
export function washFloor(bg: string, fg: string): number {
  const behind = contrast(fg, "#ffffff") < contrast(fg, "#000000") ? "#ffffff" : "#000000";
  const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  for (let a = 0.3; a < 0.95; a += 0.05) {
    const seen = `#${[1, 3, 5].map((i) => Math.round(ch(bg, i) * a + ch(behind, i) * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
    if (contrast(fg, seen) >= 4.5) return +a.toFixed(2);
  }
  return 0.95;
}

/**
 * Emit the theme as CSS. Global tokens live on `.cf-theme`; each surface
 * re-scopes the same `--cf-bg/--cf-fg/...` variables, so block CSS only ever
 * reads the generic names and nests correctly.
 */
/**
 * Type sizes [min, max] in px at the narrowest and widest layouts, per text-size setting.
 * "compact" is a smaller scale (body 17, h2 32, h3 24 at desktop width).
 */
const TYPE_SCALES = {
  standard: { display: [40, 72], h1: [32, 52], h2: [26, 38], h3: [21, 26], lead: [19, 23], body: [17, 19], small: [14, 15], label: [13, 14] },
  compact: { display: [36, 60], h1: [28, 44], h2: [24, 32], h3: [20, 24], lead: [17, 20], body: [16, 17], small: [13, 14], label: [12, 13] },
  large: { display: [44, 80], h1: [35, 58], h2: [28, 42], h3: [23, 29], lead: [21, 25], body: [19, 21], small: [16, 17], label: [14, 15] },
} as const;

export function themeToCss(t: ThemeTokens, scope = ".cf-theme"): string {
  const hs = t.headingScale;
  const ts = TYPE_SCALES[t.textSize ?? "standard"];
  const h = (min: number, max: number) => fluid(min * hs, max * hs);
  const tr = t.fonts.heading.tracking ?? 1;
  const font = (f: { family: string; fallback: string }) => `${cssString(f.family)}, ${f.fallback}`;
  const m = t.motion;

  const palettes = Object.entries(t.palettes)
    .flatMap(([name, p]) => Object.entries(p).map(([tone, hex]) => `--cf-${name}-${tone}:${hex};`))
    .join("");

  const global = [
    `color-scheme:${t.mode};`,
    `--cf-font-heading:${font(t.fonts.heading)};`,
    `--cf-font-body:${font(t.fonts.body)};`,
    `--cf-font-ui:${font(t.fonts.ui ?? t.fonts.body)};`,
    `--cf-font-mono:${t.fonts.mono};`,
    `--cf-heading-weight:${t.fonts.heading.headingWeight ?? 700};`,
    `--cf-step-display:${h(ts.display[0], ts.display[1])};`,
    `--cf-step-h1:${h(ts.h1[0], ts.h1[1])};`,
    `--cf-step-h2:${h(ts.h2[0], ts.h2[1])};`,
    `--cf-step-h3:${h(ts.h3[0], ts.h3[1])};`,
    `--cf-step-lead:${fluid(ts.lead[0], ts.lead[1])};`,
    `--cf-step-body:${fluid(ts.body[0], ts.body[1])};`,
    `--cf-step-small:${fluid(ts.small[0], ts.small[1])};`,
    `--cf-step-label:${fluid(ts.label[0], ts.label[1])};`,
    `--cf-track-display:${(-0.03 * tr).toFixed(4)}em;`,
    `--cf-track-h1:${(-0.025 * tr).toFixed(4)}em;`,
    `--cf-track-h2:${(-0.02 * tr).toFixed(4)}em;`,
    `--cf-track-h3:${(-0.01 * tr).toFixed(4)}em;`,
    `--cf-gutter:${fluid(20, 48)};`,
    // Block padding is per side, so the gap between two blocks is twice this.
    `--cf-pad-S:${fluid(12, 20)};`,
    `--cf-pad-M:${fluid(22, 38)};`,
    `--cf-pad-L:${fluid(44, 80)};`,
    `--cf-pad-XL:${fluid(72, 128)};`,
    `--cf-w-narrow:600px;--cf-w-text:720px;--cf-w-wide:1040px;`,
    `--cf-radius-sm:${t.radius.sm}px;--cf-radius-md:${t.radius.md}px;--cf-radius-lg:${t.radius.lg}px;--cf-radius-soft:16px;`,
    `--cf-shadow-1:${t.shadow[1]};--cf-shadow-2:${t.shadow[2]};--cf-shadow-3:${t.shadow[3]};`,
    `--cf-card-border:${t.cardStyle === "shadow" ? "0" : "1px"};`,
    `--cf-card-shadow:${t.cardStyle === "border" ? "none" : "var(--cf-shadow-1)"};`,
    `--cf-dur-fast:${(m.durationBase * 0.4).toFixed(3)}s;`,
    `--cf-dur:${m.durationBase}s;`,
    `--cf-dur-slow:${(m.durationBase * 1.6).toFixed(3)}s;`,
    `--cf-ease:cubic-bezier(${m.ease.join(",")});`,
    `--cf-ease-out:cubic-bezier(0.2, 0.8, 0.2, 1);`,
    `--cf-distance:${m.distance}px;`,
    palettes,
    chartSeries(t.palettes, t.mode, [t.surfaces.page.bg, t.surfaces.raised.bg]).map((c, i) => `--cf-series-${i + 1}:${c};`).join(""),
  ].join("");

  // A Training Deck slide is laid out at 1280px and scaled to the screen, so its type and spacing are the
  // values at 1280px wide (each fluid token's maximum) whatever the window's width.
  const px = (n: number) => `${+(n / 16).toFixed(4)}rem`;
  const slide = [
    `--cf-step-display:${px(ts.display[1] * hs)};--cf-step-h1:${px(ts.h1[1] * hs)};--cf-step-h2:${px(ts.h2[1] * hs)};--cf-step-h3:${px(ts.h3[1] * hs)};`,
    `--cf-step-lead:${px(ts.lead[1])};--cf-step-body:${px(ts.body[1])};--cf-step-small:${px(ts.small[1])};--cf-step-label:${px(ts.label[1])};`,
    `--cf-gutter:${px(48)};--cf-pad-S:${px(20)};--cf-pad-M:${px(38)};--cf-pad-L:${px(80)};--cf-pad-XL:${px(128)};`,
  ].join("");

  /** A surface's elements. A block with plain cards keeps its own colors on them. */
  const on = (s: string) => `[data-surface="${s}"]${s === "raised" ? ':not([data-cards="plain"] *)' : ""}`;
  const blocks: string[] = [...t.fonts.faces.map(fontFaceCss), `${scope}{${global}}`, `${scope} .cf-slide[data-fit]{${slide}}`];
  for (const s of SURFACES) {
    const sel =
      s === "page"
        ? `${scope},${scope} [data-surface="page"]`
        : `${scope} ${on(s)},${scope}[data-surface="${s}"]`;
    blocks.push(`${sel}{${surfaceVars(t.surfaces[s as Surface])}}`);
  }
  // Custom block colors come after the surfaces so they win on the block itself;
  // anything inside with its own data-surface still re-scopes.
  for (const [hex, tokens] of Object.entries(t.custom ?? {})) blocks.push(`${scope} [data-bg="${hex}"]{${surfaceVars(tokens)}--cf-wash-min:${washFloor(tokens.bg, tokens.fgHeading)};}`);
  // Accent colors: --cf-acc-fill / --cf-acc-fg for filled controls, --cf-acc-line for lines
  // and icons drawn on the surface (solved per surface, so the nearest surface wins).
  for (const [hex, a] of Object.entries(t.accents ?? {})) {
    blocks.push(`${scope} [data-accent="${hex}"]{--cf-acc-fill:${a.fill};--cf-acc-fg:${a.fillFg};--cf-acc-line:${a.line.page ?? a.fill};}`);
    for (const [surf, line] of Object.entries(a.line)) {
      if (surf === "page") continue;
      const sel = surf.startsWith("bg#") ? `[data-bg="${surf.slice(2)}"]` : on(surf);
      blocks.push(`${scope} ${sel} [data-accent="${hex}"]{--cf-acc-line:${line};}`);
    }
  }
  for (const [hex, by] of Object.entries(t.inks ?? {})) {
    blocks.push(`${scope} [data-ink="${hex}"]{--cf-ink:${by.page ?? hex};}`);
    for (const [surf, ink] of Object.entries(by)) {
      if (surf === "page") continue;
      const sel = surf.startsWith("bg#") ? `[data-bg="${surf.slice(2)}"]` : on(surf);
      blocks.push(`${scope} ${sel} [data-ink="${hex}"]{--cf-ink:${ink};}`);
    }
  }
  return blocks.join("\n");
}
