import type { Surface } from "@courseforge/schema";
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
    .map(([k, v]) => `--cf-${kebab(k)}:${v};`)
    .join("");
}

/**
 * Emit the theme as CSS. Global tokens live on `.cf-theme`; each surface
 * re-scopes the same `--cf-bg/--cf-fg/...` variables, so block CSS only ever
 * reads the generic names and nests correctly.
 */
export function themeToCss(t: ThemeTokens, scope = ".cf-theme"): string {
  const hs = t.headingScale;
  const h = (min: number, max: number) => fluid(min * hs, max * hs);
  const tr = t.fonts.heading.tracking ?? 1;
  const font = (f: { family: string; fallback: string }) => `"${f.family}", ${f.fallback}`;
  const m = t.motion;

  const palettes = Object.entries(t.palettes)
    .flatMap(([name, p]) => Object.entries(p).map(([tone, hex]) => `--cf-${name}-${tone}:${hex};`))
    .join("");

  const global = [
    `color-scheme:${t.mode};`,
    `--cf-font-heading:${font(t.fonts.heading)};`,
    `--cf-font-body:${font(t.fonts.body)};`,
    `--cf-font-mono:${t.fonts.mono};`,
    `--cf-heading-weight:${t.fonts.heading.headingWeight ?? 700};`,
    `--cf-step-display:${h(40, 72)};`,
    `--cf-step-h1:${h(32, 52)};`,
    `--cf-step-h2:${h(26, 38)};`,
    `--cf-step-h3:${h(21, 26)};`,
    `--cf-step-lead:${fluid(19, 23)};`,
    `--cf-step-body:${fluid(17, 19)};`,
    `--cf-step-small:${fluid(14, 15)};`,
    `--cf-step-label:${fluid(13, 14)};`,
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
    `--cf-radius-sm:${t.radius.sm}px;--cf-radius-md:${t.radius.md}px;--cf-radius-lg:${t.radius.lg}px;`,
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
  ].join("");

  const blocks: string[] = [`${scope}{${global}}`];
  for (const s of SURFACES) {
    const sel =
      s === "page"
        ? `${scope},${scope} [data-surface="page"]`
        : `${scope} [data-surface="${s}"],${scope}[data-surface="${s}"]`;
    blocks.push(`${sel}{${surfaceVars(t.surfaces[s as Surface])}}`);
  }
  return blocks.join("\n");
}
