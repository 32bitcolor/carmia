import { contrast, difference, palette, toOklch, type Palette } from "./color.ts";

/** Closer than this, two series look like one; a stand-in has to be clearly further away. */
const ALIKE = 0.05;
const APART = 0.12;

/**
 * Six chart colors, 3:1 on the page and on cards (WCAG 1.4.11), each clearly different from the others. They're the
 * theme's own colors; where a brand's colors are too alike (or the same), a lighter or darker tone or another hue
 * stands in.
 */
export function chartSeries(p: Record<"primary" | "secondary" | "accent" | "neutral", Palette>, mode: "light" | "dark", backgrounds: string[]): string[] {
  const [main, deep] = mode === "light" ? ([600, 800] as const) : ([300, 200] as const);
  const wanted = [p.primary[main], p.accent[main], p.secondary[main], p.primary[deep], p.accent[deep], p.neutral[main]];
  const tones = mode === "light" ? ([600, 800, 700, 900, 500] as const) : ([300, 100, 400, 200, 500] as const);
  const brand = toOklch(p.primary[500]);
  const hues = [180, 90, 270, 45, 225, 135, 315].map((turn) => palette({ ...brand, c: Math.max(brand.c, 0.09), h: (brand.h + turn) % 360 }));
  const spare = [p.accent, p.secondary, p.primary, ...hues].flatMap((x) => tones.map((t) => x[t]));
  const out: string[] = [];
  const least = (c: string) => Math.min(1, ...out.map((o) => difference(c, o)));
  for (const want of wanted) {
    const usable = spare.filter((c) => backgrounds.every((bg) => contrast(c, bg) >= 3));
    out.push(least(want) >= ALIKE ? want : (usable.find((c) => least(c) >= APART) ?? usable.sort((a, b) => least(b) - least(a))[0] ?? want));
  }
  return out;
}
