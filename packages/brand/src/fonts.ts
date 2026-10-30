import { BUNDLED_FONTS } from "@courseforge/design";
import type { FontFallback } from "@courseforge/schema";

const GENERIC = new Set([
  "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded",
  "-apple-system", "blinkmacsystemfont", "segoe ui", "helvetica neue", "helvetica", "arial", "sans", "emoji", "math", "fangsong",
  "apple color emoji", "segoe ui emoji", "segoe ui symbol", "noto color emoji", "inherit", "initial", "unset", "times", "times new roman", "georgia",
]);
const SERIFS = /\b(serif|georgia|times|garamond|baskerville|caslon|didot|bodoni|playfair|merriweather|lora|fraunces|crimson|libre baskerville|pt serif|source serif|noto serif|dm serif|spectral|cormorant|tiempos|charter)\b/i;
const MONOS = /\b(mono|monospace|code|courier|consolas|menlo)\b/i;

const clean = (f: string) => f.trim().replace(/^["']|["']$/g, "").trim();

/** The first real (non-generic, non-system) family in a CSS font-family list. */
export function primaryFamily(list: string): string | null {
  for (const part of list.split(",")) {
    const f = clean(part);
    if (f && !GENERIC.has(f.toLowerCase()) && !f.startsWith("var(")) return f.replace(/(_Fallback|Fallback)(_\w+)?$/, "").trim() || null;
  }
  return null;
}

/** Which generic family a font (or its fallback list) belongs to. */
export function fallbackOf(list: string): FontFallback {
  const generics = list.toLowerCase();
  if (/\bmonospace\b/.test(generics)) return "mono";
  if (/(^|,)\s*serif\b/.test(generics) || /\bui-serif\b/.test(generics)) return "serif";
  if (/sans-serif/.test(generics)) return "sans";
  const fam = primaryFamily(list) ?? list;
  if (MONOS.test(fam)) return "mono";
  if (SERIFS.test(fam) && !/sans/i.test(fam)) return "serif";
  return "sans";
}

/** "Inter" → "Inter Variable" when the player already ships it. */
export function bundledFamily(family: string): string | null {
  const f = family.replace(/\s+variable$/i, "").trim().toLowerCase();
  return BUNDLED_FONTS.find((b) => b.replace(/ Variable$/, "").toLowerCase() === f) ?? null;
}

/**
 * Next.js and other bundlers rename self-hosted fonts ("__Inter_a1b2c3",
 * "interVariable"). Undo the obvious manglings so the family can be found on
 * Google Fonts.
 */
export function readableFamily(family: string): string {
  let f = family.replace(/^__/, "").replace(/_[0-9a-f]{5,}$/i, "").replace(/[_-]/g, " ");
  f = f.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+(Variable|Var|VF|Web|Webfont)$/i, "").trim();
  return f.replace(/\b\w/g, (m) => m.toUpperCase());
}
