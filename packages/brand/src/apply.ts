import { contrast, resolveTheme, SURFACES, type ThemeTokens } from "@carmia/design";
import type { Course, KitLock, Media, ThemeSettings } from "@carmia/schema";
import type { BrandKit } from "./kit.ts";

export interface KitRef {
  id: string;
  version: number;
}

/** The course theme a kit produces (a self-contained snapshot: fonts travel with the course). */
export function kitToTheme(kit: BrandKit, ref: KitRef): ThemeSettings {
  const { heading, body } = kit.typography;
  const embeddable = (f: typeof heading) => f.license !== "unknown";
  return {
    preset: kit.base,
    mode: kit.mode,
    motion: kit.motion,
    brand: {
      primary: kit.colors.primary,
      ...(kit.colors.secondary && { secondary: kit.colors.secondary }),
      ...(kit.colors.accent && { accent: kit.colors.accent }),
      ...(kit.colors.neutral && { neutral: kit.colors.neutral }),
      ...(kit.colors.heading && { headingColor: kit.colors.heading }),
      headingFont: heading.family,
      bodyFont: body.family,
      headingFallback: heading.fallback,
      bodyFallback: body.fallback,
      ...(heading.weight && { headingWeight: heading.weight }),
      shape: kit.shape,
      ...(kit.colors.contrast && kit.colors.contrast !== "auto" && { contrast: kit.colors.contrast }),
    },
    ...(kitSwatches(kit).length && { swatches: kitSwatches(kit) }),
    // Both uses' files, even when they share a family: headings carry only their weight, so dropping the
    // body's files left body text in the heading's (bold) file. One rule per weight and style.
    fonts: [...(embeddable(heading) ? heading.faces : []), ...(embeddable(body) ? body.faces : [])].filter(
      (f, i, all) => all.findIndex((x) => x.family.toLowerCase() === f.family.toLowerCase() && x.weight === f.weight && x.style === f.style) === i,
    ),
    // Text size belongs to the course, not the kit: replaceTheme keeps the course's.
    textSize: "standard",
    kit: { id: ref.id, name: kit.name, version: ref.version, locks: kit.locks },
  };
}

/** The kit's colors as #rrggbb, for color pickers: the roles, then the palette (no repeats, at most 24). */
export function kitSwatches(kit: BrandKit): string[] {
  const out: string[] = [];
  for (const c of [kit.colors.primary, kit.colors.secondary, kit.colors.accent, kit.colors.neutral, kit.colors.heading, ...kit.colors.palette.map((p) => p.value)]) {
    const hex = c?.trim().toLowerCase();
    if (hex && /^#[0-9a-f]{6}$/.test(hex) && !out.includes(hex)) out.push(hex);
  }
  return out.slice(0, 24);
}

/** The logo for a cover in this mode (on-dark variant for dark themes when there is one). */
function kitLogo(kit: BrandKit): Media | undefined {
  return (kit.mode === "dark" ? kit.logo.onDark ?? kit.logo.primary : kit.logo.primary ?? kit.logo.onDark) ?? undefined;
}

/** Apply a kit to a course document: theme snapshot plus the cover logo. */
export function applyKit(course: Course, kit: BrandKit, ref: KitRef): Pick<Course, "theme" | "cover"> {
  const logo = kitLogo(kit);
  return { theme: kitToTheme(kit, ref), cover: { ...course.cover, ...(logo ? { logo } : {}) } };
}

/** Which parts of a theme a lock protects. */
const LOCKED_FIELDS: Record<KitLock, string[]> = {
  colors: ["brand.primary", "brand.secondary", "brand.accent", "brand.neutral", "brand.headingColor", "brand.contrast", "preset"],
  typography: ["brand.headingFont", "brand.bodyFont", "brand.headingFallback", "brand.bodyFallback", "brand.headingWeight", "fonts"],
  shape: ["brand.shape"],
  mode: ["mode"],
  motion: ["motion"],
  logo: [],
};

/**
 * Locked parts a theme change would alter. Empty means the change is allowed.
 * Detaching from the kit (kit: null) is itself refused while anything is locked.
 */
export function lockViolations(current: ThemeSettings, change: Record<string, unknown>): string[] {
  const locks = current.kit?.locks ?? [];
  if (!locks.length) return [];
  const get = (o: unknown, path: string) => path.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);
  const out: string[] = [];
  if ("kit" in change && (change.kit === null || (change.kit as { id?: string })?.id !== current.kit?.id)) out.push("kit (the course is locked to its brand kit)");
  for (const lock of locks) {
    for (const path of LOCKED_FIELDS[lock]) {
      const next = get(change, path);
      if (next === undefined) continue;
      if (JSON.stringify(next) !== JSON.stringify(get(current, path))) out.push(`${path} (locked: ${lock})`);
    }
  }
  return out;
}

interface ContrastReport {
  /** Every text/background pair passes WCAG 2.2 AA in both modes. */
  pass: boolean;
  checks: number;
  failures: string[];
  /** Plain-language notes on what the solver moved. */
  adjustments: string[];
  /** The exact brand primary is used as a surface. */
  brandSurfaceExact: boolean;
  /** Accessible text color for links on white, for the skill export. */
  linkOnWhite: string;
}

const PAIRS: [keyof ThemeTokens["surfaces"]["page"], number][] = [["fg", 4.5], ["fgHeading", 4.5], ["fgMuted", 4.5], ["accent", 4.5], ["success", 4.5], ["danger", 4.5], ["focus", 3]];

const HUMAN: Record<string, string> = { fg: "body text", fgHeading: "headings", fgMuted: "secondary text", accent: "links and icons", focus: "focus rings" };

/** Check a kit's theme in both modes and explain any color the solver had to move. */
export function contrastReport(kit: BrandKit): ContrastReport {
  const failures: string[] = [];
  const notes = new Set<string>();
  let checks = 0;
  let exact = false;
  let linkOnWhite = kit.colors.primary;
  for (const mode of ["light", "dark"] as const) {
    const t = resolveTheme({ ...kitToTheme(kit, { id: "", version: 0 }), mode });
    for (const s of SURFACES) {
      const v = t.surfaces[s];
      for (const [k, min] of PAIRS) {
        checks++;
        const c = contrast(v[k] as string, v.bg);
        if (c < min) failures.push(`${mode} ${s}: ${k} ${c.toFixed(2)}:1 < ${min}:1`);
      }
      checks++;
      if (contrast(v.fillFg, v.fill) < 4.5) failures.push(`${mode} ${s}: button text on fill`);
    }
    if (mode === "light") {
      exact = t.surfaces.brand.bg.toLowerCase() === kit.colors.primary.toLowerCase();
      linkOnWhite = t.surfaces.raised.accent;
    }
    // One plain sentence per kind of text, naming the surfaces (focus rings are always tuned; not worth a note).
    const moved = new Map<string, string[]>();
    for (const a of t.adjustments) {
      const [surface, key] = a.split(".");
      if (!surface || !key || !HUMAN[key] || key === "focus") continue;
      if (mode === "light" && (surface === "page" || surface === "raised") && key === "accent") {
        notes.add(`The primary (${kit.colors.primary}) is too light for text on white, so links and icons use ${t.surfaces.page.accent}. The exact color is kept for brand bands${t.surfaces.page.fill.toLowerCase() === kit.colors.primary.toLowerCase() ? " and buttons" : ""}.`);
        continue;
      }
      moved.set(key, [...(moved.get(key) ?? []), surface.replace("-", " ")]);
    }
    for (const [key, surfaces] of moved) notes.add(`${mode === "dark" ? "Dark" : "Light"} mode: ${HUMAN[key]} on ${surfaces.length > 2 ? `${surfaces.length} surfaces` : `the ${surfaces.join(" and ")} surface${surfaces.length > 1 ? "s" : ""}`} were adjusted for contrast.`);
  }
  return { pass: failures.length === 0, checks, failures, adjustments: [...notes].slice(0, 8), brandSurfaceExact: exact, linkOnWhite };
}
