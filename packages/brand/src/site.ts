import { normalizeColor } from "./colors.ts";
import { emptyDraft, type Draft } from "./draft.ts";
import { fallbackOf, primaryFamily } from "./fonts.ts";

/** What the renderer's /scrape endpoint reads from a live page (apps/renderer). */
export interface SiteFacts {
  url: string;
  title: string;
  siteName?: string;
  description?: string;
  themeColor?: string;
  /** Custom properties on :root (resolved values). */
  cssVars: { name: string; value: string }[];
  /** Background / text colours weighted by the visible area they cover. */
  colors: { value: string; area: number; kind: "bg" | "text" | "border" }[];
  /** Prominent call-to-action buttons, largest first. */
  buttons: { bg: string; fg: string; radius: number; text: string; area: number; family: string }[];
  links: { color: string; count: number }[];
  headings: { tag: string; family: string; weight: number; color: string; size: number }[];
  body: { family: string; color: string; bg: string; size: number };
  header?: { bg: string; color: string };
  fontFaces: { family: string; src: string; weight: string; style: string }[];
  logos: { kind: "header" | "og" | "icon" | "apple-touch" | "svg-icon"; src?: string; png?: string; alt?: string; width: number; height: number; onDark?: boolean }[];
}

/** Variables every WordPress / editor install ships, whatever the brand. */
const FRAMEWORK_NOISE = /^--wp-(admin|block|bound|editor)|^--wp--preset--color--(black|white|cyan-bluish-gray|pale-pink|vivid-red|luminous-vivid-orange|luminous-vivid-amber|light-green-cyan|vivid-green-cyan|pale-cyan-blue|vivid-cyan-blue|vivid-purple)$|^--tw-|^--chakra-colors-(gray|red|orange|yellow|green|teal|blue|cyan|purple|pink|whiteAlpha|blackAlpha)/;

/** Font CDNs whose licences forbid self-hosting the files. */
export const NO_SELF_HOST = /(^|\.)(typekit\.net|typekit\.com|fonts\.adobe\.com|fonts\.net|fast\.fonts\.net|cloud\.typography\.com|typography\.com|myfonts\.net)$/;

/** "Acme | Ship faster" → "Acme" (the shortest brand-looking part). */
export function siteNameFrom(f: Pick<SiteFacts, "title" | "siteName" | "url">): string {
  if (f.siteName && f.siteName.length <= 40) return f.siteName.trim();
  const parts = f.title.split(/\s+[|–—·:\\/-]\s+/).map((s) => s.trim()).filter(Boolean);
  const host = new URL(f.url).hostname.replace(/^www\./, "").split(".")[0]!;
  const match = parts.find((p) => p.toLowerCase().replace(/[^a-z0-9]/g, "").includes(host.replace(/[^a-z0-9]/g, "")));
  if (match && match.length <= 40) return match;
  return host.charAt(0).toUpperCase() + host.slice(1);
}

/** Turn page facts into importer evidence. Strongest signals: CTA buttons, links, the header, then area. */
export function inferFromSite(f: SiteFacts): Draft {
  const d = emptyDraft("url", f.url);
  d.name = siteNameFrom(f);
  if (f.description) d.description = f.description.slice(0, 300);

  const totalArea = f.colors.reduce((s, c) => s + c.area, 0) || 1;
  for (const c of f.colors) {
    const share = c.area / totalArea;
    if (share < 0.002) continue;
    // Text colours tell us about neutrals; backgrounds about brand surfaces.
    d.colors.push({ value: c.value, weight: share * (c.kind === "bg" ? 10 : 6), context: c.kind === "text" ? "text" : c.kind === "bg" ? "surface" : "border" });
  }
  const btnArea = f.buttons.reduce((s, b) => s + b.area, 0) || 1;
  f.buttons.forEach((b, i) => d.colors.push({ value: b.bg, weight: 3 * (b.area / btnArea) + (i === 0 ? 1 : 0), context: "button" }));
  const linkTotal = f.links.reduce((s, l) => s + l.count, 0) || 1;
  for (const l of f.links) d.colors.push({ value: l.color, weight: 1.5 * (l.count / linkTotal), context: "link accent" });
  if (f.header) d.colors.push({ value: f.header.bg, weight: 0.8, context: "header surface" });
  if (f.themeColor) d.colors.push({ value: f.themeColor, weight: 1.2, context: "brand theme-color" });
  // Variable names are hints, not proof: frameworks ship unused defaults (Bootstrap's --bs-primary).
  for (const v of f.cssVars.filter((v) => !FRAMEWORK_NOISE.test(v.name))) d.colors.push({ value: v.value, context: `variable ${v.name.replace(/^--/, "").replace(/-/g, " ")}`, weight: 0.3 });
  d.colors.push({ value: f.body.color, weight: 1, context: "body text" });
  d.colors.push({ value: f.body.bg, weight: 0.5, context: "background" });
  for (const h of f.headings.slice(0, 3)) d.colors.push({ value: h.color, weight: 0.4, context: "heading text" });

  const body = primaryFamily(f.body.family);
  if (body) d.fonts.push({ family: body, role: "body", fallback: fallbackOf(f.body.family), score: 5 });
  const hs = f.headings.filter((h) => primaryFamily(h.family));
  for (const h of hs) {
    const w = h.tag === "h1" ? 4 : h.tag === "h2" ? 3 : 1;
    d.fonts.push({ family: primaryFamily(h.family)!, role: "heading", fallback: fallbackOf(h.family), weight: h.weight, score: w });
  }
  for (const v of f.cssVars) {
    if (/^--(font|typeface)/.test(v.name)) {
      const fam = primaryFamily(v.value);
      if (fam) d.fonts.push({ family: fam, fallback: fallbackOf(v.value), score: 0.5 });
    }
  }
  d.faces = f.fontFaces.filter((x) => /^https:\/\//.test(x.src) && !NO_SELF_HOST.test(new URL(x.src).hostname)).map((x) => ({ family: x.family.replace(/^["']|["']$/g, ""), url: x.src, weight: x.weight || "400", style: x.style === "italic" ? "italic" : "normal" }));

  const radii = f.buttons.map((b) => b.radius).filter((r) => r >= 0).sort((a, b) => a - b);
  if (radii.length) d.radius = Math.min(radii[Math.floor(radii.length / 2)]!, 40);

  const bg = normalizeColor(f.body.bg);
  if (bg) {
    const sum = parseInt(bg.slice(1, 3), 16) + parseInt(bg.slice(3, 5), 16) + parseInt(bg.slice(5, 7), 16);
    d.mode = sum < 3 * 60 ? "dark" : "light";
  }

  for (const l of f.logos) {
    const big = Math.min(l.width, 400) / 40;
    if (l.kind === "header") d.logos.push({ kind: l.onDark ? "onDark" : "primary", ...(l.png && { png: l.png }), ...(l.src && { src: l.src }), alt: l.alt ?? "", score: 10 + big });
    else if (l.kind === "apple-touch" || l.kind === "svg-icon") d.logos.push({ kind: "mark", src: l.src, alt: "", score: l.kind === "svg-icon" ? 6 : 5 + big / 10 });
    else if (l.kind === "icon" && l.width >= 64) d.logos.push({ kind: "mark", src: l.src, alt: "", score: 3 });
  }
  if (!f.logos.some((l) => l.kind === "header")) d.notes.push("No logo was found in the site header.");
  return d;
}
