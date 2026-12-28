import { FALLBACKS, MOTION, resolveTheme, themeToCss, TONES } from "@carmia/design";
import { contrastReport, kitToTheme } from "./apply.ts";
import type { BrandKit } from "./kit.ts";

const themeOf = (kit: BrandKit, mode?: "light" | "dark") => resolveTheme({ ...kitToTheme(kit, { id: "", version: 0 }), ...(mode && { mode }) });
export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";

/** Rewrite asset paths (e.g. "/assets/abc.woff2" → "fonts/abc.woff2") for packaged exports. */
type PathMap = (src: string) => string;

/** Design Tokens Community Group format (2025.10). */
export function toDTCG(kit: BrandKit): Record<string, unknown> {
  const t = themeOf(kit, "light");
  const color = (v: string) => ({ $type: "color", $value: v });
  const scale = (p: Record<number, string>) => Object.fromEntries(TONES.map((tone) => [tone, color(p[tone]!)]));
  const fam = (f: BrandKit["typography"]["heading"]) => ({ $type: "fontFamily", $value: [f.family, ...FALLBACKS[f.fallback].split(/,\s*/).map((x) => x.replace(/"/g, ""))] });
  const dim = (px: number) => ({ $type: "dimension", $value: { value: px, unit: "px" } });
  const m = MOTION[kit.motion];
  return {
    $description: `${kit.name} brand tokens, exported from Carmia`,
    color: {
      brand: {
        primary: color(kit.colors.primary),
        ...(kit.colors.secondary && { secondary: color(kit.colors.secondary) }),
        ...(kit.colors.accent && { accent: color(kit.colors.accent) }),
        ...(kit.colors.neutral && { neutral: color(kit.colors.neutral) }),
        ...(kit.colors.heading && { heading: color(kit.colors.heading) }),
      },
      palette: Object.fromEntries(Object.entries(t.palettes).map(([k, p]) => [k, scale(p)])),
      text: { default: color(t.surfaces.page.fg), heading: color(t.surfaces.page.fgHeading), muted: color(t.surfaces.page.fgMuted), link: color(t.surfaces.page.accent) },
      surface: { page: color(t.surfaces.page.bg), subtle: color(t.surfaces.subtle.bg), raised: color(t.surfaces.raised.bg), brand: color(t.surfaces.brand.bg), inverse: color(t.surfaces.inverse.bg) },
      feedback: { success: color(t.surfaces.page.success), danger: color(t.surfaces.page.danger), warning: color(t.surfaces.page.warning), info: color(t.surfaces.page.info) },
      ...(kit.colors.palette.length && { reference: Object.fromEntries(kit.colors.palette.map((c, i) => [slug(c.name) || `color-${i + 1}`, color(c.value)])) }),
    },
    font: { heading: fam(kit.typography.heading), body: fam(kit.typography.body) },
    fontWeight: { heading: { $type: "fontWeight", $value: kit.typography.heading.weight ?? 700 } },
    radius: { sm: dim(t.radius.sm), md: dim(t.radius.md), lg: dim(t.radius.lg) },
    duration: { fast: { $type: "duration", $value: { value: Math.round(m.durationBase * 400), unit: "ms" } }, base: { $type: "duration", $value: { value: Math.round(m.durationBase * 1000), unit: "ms" } } },
    easing: { standard: { $type: "cubicBezier", $value: m.ease } },
  };
}

/** The full theme as CSS custom properties on :root (light), plus a dark-mode block. */
export function toCssVariables(kit: BrandKit, map: PathMap = (s) => s): string {
  const withPaths = { ...kit, typography: { heading: { ...kit.typography.heading, faces: kit.typography.heading.faces.map((f) => ({ ...f, src: map(f.src) })) }, body: { ...kit.typography.body, faces: kit.typography.body.faces.map((f) => ({ ...f, src: map(f.src) })) } } };
  const light = themeToCss(themeOf(withPaths, "light"), ":root");
  const dark = themeToCss({ ...themeOf(withPaths, "dark"), fonts: { ...themeOf(withPaths, "dark").fonts, faces: [] } }, '[data-mode="dark"]');
  return `/* ${kit.name}: Carmia theme tokens. Read --cf-bg/--cf-fg/--cf-accent… inside any [data-surface]. */\n${light}\n${dark}\n`;
}

/** Tailwind CSS v4 `@theme` block. */
export function toTailwind(kit: BrandKit): string {
  const t = themeOf(kit, "light");
  const lines: string[] = [];
  for (const [name, p] of Object.entries(t.palettes)) for (const tone of TONES) lines.push(`  --color-${name}-${tone}: ${p[tone]};`);
  lines.push(`  --color-primary: ${kit.colors.primary};`);
  if (kit.colors.secondary) lines.push(`  --color-secondary: ${kit.colors.secondary};`);
  if (kit.colors.accent) lines.push(`  --color-accent: ${kit.colors.accent};`);
  if (kit.colors.heading) lines.push(`  --color-heading: ${t.surfaces.page.fgHeading};`);
  lines.push(`  --color-link: ${t.surfaces.page.accent};`, `  --color-ink: ${t.surfaces.page.fg};`, `  --color-ink-muted: ${t.surfaces.page.fgMuted};`);
  lines.push(`  --font-heading: "${kit.typography.heading.family}", ${FALLBACKS[kit.typography.heading.fallback]};`, `  --font-sans: "${kit.typography.body.family}", ${FALLBACKS[kit.typography.body.fallback]};`);
  lines.push(`  --radius-sm: ${t.radius.sm}px;`, `  --radius-md: ${t.radius.md}px;`, `  --radius-lg: ${t.radius.lg}px;`);
  return `/* ${kit.name} brand for Tailwind CSS v4, exported from Carmia */\n@theme {\n${lines.join("\n")}\n}\n`;
}

const bullet = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");

/**
 * SKILL.md for a Claude skill package, so the same brand drives Claude's other
 * work (documents, slides, web pages). `files` lists what the package ships.
 */
export function toSkillMarkdown(kit: BrandKit, files: { logos: { path: string; kind: string }[]; fonts: { path: string; family: string; weight: string; style: string }[] }): string {
  const t = themeOf(kit, "light");
  const r = contrastReport(kit);
  const name = `${slug(kit.name)}-brand`;
  const swatch = (label: string, hex: string | undefined, use: string) => (hex ? `| ${label} | \`${hex}\` | ${use} |` : "");
  const colors = [
    swatch("Primary", kit.colors.primary, "The main brand color: buttons, brand bands, key highlights"),
    swatch("Secondary", kit.colors.secondary, "Supporting brand color"),
    swatch("Accent", kit.colors.accent, "Small highlights; use sparingly"),
    swatch("Neutral", kit.colors.neutral, "Grays are tinted toward this color"),
    swatch("Body text", t.surfaces.page.fg, "Paragraph text on light backgrounds"),
    swatch("Headings", t.surfaces.page.fgHeading, "Headings on light backgrounds"),
    swatch("Links on white", r.linkOnWhite, "Text-sized links and icons on white (AA-safe)"),
    swatch("Page background", t.surfaces.page.bg, "Default page"),
    swatch("Text on primary", t.surfaces.brand.fg, "Text placed on the primary color"),
  ].filter(Boolean);
  const extra = kit.colors.palette.filter((c) => ![kit.colors.primary, kit.colors.secondary, kit.colors.accent, kit.colors.neutral, kit.colors.heading].includes(c.value)).slice(0, 12);
  const font = (f: BrandKit["typography"]["heading"], role: string) =>
    `- **${role}:** ${f.family.replace(/ Variable$/, "")}${role === "Headings" && f.weight ? ` (weight ${f.weight})` : ""}, falling back to ${f.fallback === "serif" ? "Georgia, serif" : f.fallback === "mono" ? "a monospace font" : "Arial / system sans-serif"}.${f.intended ? ` (The brand's own typeface is ${f.intended}; use it instead where it's installed and licensed.)` : ""}`;
  const fontFiles = files.fonts.length ? `\nFont files are in \`fonts/\`:\n${bullet(files.fonts.map((f) => `\`${f.path}\` (${f.family} ${f.weight}${f.style === "italic" ? " italic" : ""})`))}\n` : "";
  const logos = files.logos.length
    ? bullet(files.logos.map((l) => `\`${l.path}\`: ${l.kind === "onDark" ? "for dark backgrounds" : l.kind === "mark" ? "square mark / icon" : "primary logo for light backgrounds"}`))
    : "No logo files are included.";
  const g = kit.guidance;
  return `---
name: ${name}
description: Applies the ${kit.name} brand (colors, typography, logo, voice and tone) to any artifact Claude creates, such as documents, slides, web pages, charts and courses. Use whenever something should look or sound like ${kit.name}.
---

# ${kit.name} brand

${kit.description ? `${kit.description}\n\n` : ""}Apply these rules whenever you make something for ${kit.name}. \`tokens.json\` (Design Tokens format), \`theme.css\` (CSS variables) and \`tailwind.css\` (Tailwind v4 \`@theme\`) contain the same values in machine-readable form.

## Colors

| Role | Value | Use |
|---|---|---|
${colors.join("\n")}
${extra.length ? `\nOther brand colors: ${extra.map((c) => `${c.name} \`${c.value}\``).join(", ")}.\n` : ""}
Accessibility: every text color above meets WCAG 2.2 AA on its intended background. Use the "Links on white" value, not the raw primary, for text-sized links. Put text on the primary color only in the "Text on primary" color.

## Typography

${font(kit.typography.heading, "Headings")}
${font(kit.typography.body, "Body")}
- Use sentence case for headings. Don't set text in all capitals.
${fontFiles}
## Shape and layout

- Corners: ${kit.shape} (${t.radius.sm}px small, ${t.radius.md}px medium, ${t.radius.lg}px large).
- Default appearance: ${kit.mode} mode. Motion personality: ${kit.motion}.

## Logo

${logos}

Keep clear space around the logo, don't recolor or stretch it, and use the dark-background version on dark or photographic backgrounds.
${g.voice ? `\n## Voice and tone\n\n${g.voice}\n` : ""}${g.do.length ? `\n## Do\n\n${bullet(g.do)}\n` : ""}${g.dont.length ? `\n## Don't\n\n${bullet(g.dont)}\n` : ""}${g.imagery ? `\n## Imagery\n\n${g.imagery}\n` : ""}`;
}
