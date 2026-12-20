import type { MotionPersonality } from "@carmia/schema";

export type Shape = "sharp" | "soft" | "round";

export interface FontSpec {
  /** CSS family name as loaded (e.g. "Inter Variable"). */
  family: string;
  fallback: string;
  /** Weight used for headings in this family. */
  headingWeight?: number;
  /** Letter-spacing multiplier for headings (1 = spec default). */
  tracking?: number;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  mode: "light" | "dark";
  primary: string;
  secondary?: string;
  accent?: string;
  /** Neutral chroma: how strongly grays are tinted towards the primary hue. */
  neutralTint: number;
  heading: FontSpec;
  body: FontSpec;
  shape: Shape;
  motion: MotionPersonality;
  /** Multiplier on heading sizes (editorial themes run larger). */
  headingScale: number;
  /** Cards use a border, a shadow, or both lightly. */
  cardStyle: "border" | "shadow" | "both";
}

const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF = 'ui-serif, Georgia, "Times New Roman", serif';
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
export const FALLBACKS = { sans: SANS, serif: SERIF, mono: MONO } as const;

/** Families every player ships with (no font files needed). */
export const BUNDLED_FONTS = ["Inter Variable", "Manrope Variable", "Fraunces Variable", "Space Grotesk Variable", "DM Sans Variable"] as const;

export const PRESETS: Record<string, ThemePreset> = {
  meridian: {
    id: "meridian",
    name: "Meridian",
    description: "Clean, modern and confident. A safe default for corporate training.",
    mode: "light",
    primary: "#2f5bea",
    accent: "#0ea5a4",
    neutralTint: 0.012,
    heading: { family: "Manrope Variable", fallback: SANS, headingWeight: 750, tracking: 1 },
    body: { family: "Inter Variable", fallback: SANS },
    shape: "soft",
    motion: "crisp",
    headingScale: 1,
    cardStyle: "both",
  },
  atelier: {
    id: "atelier",
    name: "Atelier",
    description: "Editorial and warm, with a serif display face. For storytelling and leadership content.",
    mode: "light",
    primary: "#c2532f",
    accent: "#3d6b5c",
    neutralTint: 0.014,
    heading: { family: "Fraunces Variable", fallback: SERIF, headingWeight: 560, tracking: 0.6 },
    body: { family: "Inter Variable", fallback: SANS },
    shape: "sharp",
    motion: "calm",
    headingScale: 1.06,
    cardStyle: "border",
  },
  nocturne: {
    id: "nocturne",
    name: "Nocturne",
    description: "Dark and cinematic. For product launches, security and high-impact topics.",
    mode: "dark",
    primary: "#8b5cf6",
    accent: "#22d3ee",
    neutralTint: 0.02,
    heading: { family: "Space Grotesk Variable", fallback: SANS, headingWeight: 650, tracking: 0.9 },
    body: { family: "Inter Variable", fallback: SANS },
    shape: "soft",
    motion: "cinematic",
    headingScale: 1.02,
    cardStyle: "border",
  },
  grove: {
    id: "grove",
    name: "Grove",
    description: "Friendly and rounded. For onboarding, wellbeing and people topics.",
    mode: "light",
    primary: "#2f855a",
    accent: "#e0a526",
    neutralTint: 0.01,
    heading: { family: "DM Sans Variable", fallback: SANS, headingWeight: 700, tracking: 0.7 },
    body: { family: "DM Sans Variable", fallback: SANS },
    shape: "round",
    motion: "playful",
    headingScale: 1,
    cardStyle: "shadow",
  },
};

/** Named theme colors for the Colors section (any of them, or a custom color, becomes the primary). */
export const COLOR_PRESETS = [
  { id: "cobalt", name: "Cobalt", hex: "#2f5bea" },
  { id: "lagoon", name: "Lagoon", hex: "#0e7c86" },
  { id: "forest", name: "Forest", hex: "#2f855a" },
  { id: "violet", name: "Violet", hex: "#7c3aed" },
  { id: "ruby", name: "Ruby", hex: "#d03050" },
  { id: "ember", name: "Ember", hex: "#e0622c" },
  { id: "marigold", name: "Marigold", hex: "#e0a526" },
  { id: "slate", name: "Slate", hex: "#475569" },
] as const;

export interface FontPairing {
  id: string;
  name: string;
  /** What it suits, in a few words. */
  mood: string;
  heading: { family: string; weight: number; fallback: "sans" | "serif" };
  body: { family: string; fallback: "sans" | "serif" };
}

/** Heading + body pairings from the bundled families (they need no font files, so they work offline and in every export). */
export const FONT_PAIRINGS: FontPairing[] = [
  { id: "modern", name: "Modern", mood: "Clean and confident", heading: { family: "Manrope Variable", weight: 750, fallback: "sans" }, body: { family: "Inter Variable", fallback: "sans" } },
  { id: "editorial", name: "Editorial", mood: "Warm storytelling", heading: { family: "Fraunces Variable", weight: 560, fallback: "serif" }, body: { family: "Inter Variable", fallback: "sans" } },
  { id: "technical", name: "Technical", mood: "Product and engineering", heading: { family: "Space Grotesk Variable", weight: 650, fallback: "sans" }, body: { family: "Inter Variable", fallback: "sans" } },
  { id: "friendly", name: "Friendly", mood: "Onboarding and people topics", heading: { family: "DM Sans Variable", weight: 700, fallback: "sans" }, body: { family: "DM Sans Variable", fallback: "sans" } },
  { id: "classic", name: "Classic", mood: "Leadership and policy", heading: { family: "Fraunces Variable", weight: 650, fallback: "serif" }, body: { family: "Manrope Variable", fallback: "sans" } },
  { id: "neutral", name: "Neutral", mood: "Quiet and readable", heading: { family: "Inter Variable", weight: 700, fallback: "sans" }, body: { family: "Inter Variable", fallback: "sans" } },
  { id: "bold", name: "Bold", mood: "Launches and campaigns", heading: { family: "Space Grotesk Variable", weight: 700, fallback: "sans" }, body: { family: "DM Sans Variable", fallback: "sans" } },
  { id: "rounded", name: "Geometric", mood: "Friendly but polished", heading: { family: "Manrope Variable", weight: 800, fallback: "sans" }, body: { family: "DM Sans Variable", fallback: "sans" } },
];

/**
 * The font files a theme needs: faces of the heading, body and interface families only. A family picked
 * and then replaced leaves its files behind otherwise, and exports would carry them.
 */
export function usedFaces<T extends { family: string }>(faces: T[], families: (string | undefined)[]): T[] {
  const norm = (f: string) => f.trim().toLowerCase().replace(/\s+variable$/, "");
  const want = new Set(families.filter((f): f is string => !!f).map(norm));
  return faces.filter((f) => want.has(norm(f.family)));
}
