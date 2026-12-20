import { FontFace, FontFallback, KitLock, Media, MotionPersonality } from "@carmia/schema";
import { z } from "zod";

export const FontSource = z.enum(["bundled", "google", "upload", "site", "system"]);
export type FontSource = z.infer<typeof FontSource>;

export const BrandFont = z.object({
  family: z.string().min(1).describe("CSS family name"),
  fallback: FontFallback.default("sans"),
  weight: z.number().int().min(100).max(900).optional().describe("Heading weight"),
  source: FontSource.default("system").describe("Where the font files come from"),
  faces: z.array(FontFace).default([]).describe("Self-hosted files (asset paths)"),
  license: z
    .enum(["open", "confirmed", "unknown"])
    .default("open")
    .describe("open: OFL/bundled. confirmed: a person confirmed the organization may embed it. unknown: not embedded"),
  intended: z.string().optional().describe("The brand's real typeface when `family` is a stand-in (e.g. a licensed font we couldn't embed)"),
  siteFiles: z
    .array(z.object({ url: z.string(), weight: z.string(), style: z.enum(["normal", "italic"]) }))
    .default([])
    .describe("Font files the brand's website serves for `intended`; imported only after someone confirms the license"),
});
export type BrandFont = z.infer<typeof BrandFont>;

export const BrandColor = z.object({
  name: z.string(),
  value: z.string().describe("Hex color"),
  role: z.string().optional().describe("Where it came from or what it's for"),
});

export const ROLE_FIELDS = ["primary", "secondary", "accent", "neutral", "heading", "body", "shape", "mode", "logo", "name"] as const;

/** The canonical brand kit document (plan §2.6). Stored as JSON; one per brand. */
export const BrandKit = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(500).default(""),
  colors: z.object({
    primary: z.string().describe("Main brand color"),
    secondary: z.string().optional(),
    accent: z.string().optional(),
    neutral: z.string().optional().describe("A brand gray: its hue tints every neutral"),
    palette: z.array(BrandColor).default([]).describe("Every brand color: offered in every color picker of courses in this brand, and in exports"),
    contrast: z.enum(["auto", "light", "dark"]).optional().describe("Text on the primary color: auto, light (white) or dark (near-black); the color is adjusted until it passes AA"),
  }),
  typography: z.object({
    heading: BrandFont.default({ family: "Manrope Variable", fallback: "sans", weight: 750, source: "bundled", faces: [], license: "open", siteFiles: [] }),
    body: BrandFont.default({ family: "Inter Variable", fallback: "sans", source: "bundled", faces: [], license: "open", siteFiles: [] }),
  }).prefault({}),
  shape: z.enum(["sharp", "soft", "round"]).default("soft"),
  mode: z.enum(["light", "dark"]).default("light"),
  motion: MotionPersonality.default("crisp"),
  base: z.string().default("meridian").describe("Starter theme the kit builds on (card style, heading scale)"),
  logo: z
    .object({
      primary: Media.optional().describe("For light backgrounds"),
      onDark: Media.optional().describe("For dark backgrounds"),
      mark: Media.optional().describe("Square symbol / icon"),
    })
    .default({}),
  guidance: z
    .object({
      voice: z.string().max(4000).default("").describe("Voice and tone"),
      do: z.array(z.string().max(400)).default([]),
      dont: z.array(z.string().max(400)).default([]),
      imagery: z.string().max(2000).default("").describe("Photo / illustration style"),
    })
    .default({ voice: "", do: [], dont: [], imagery: "" }),
  locks: z.array(KitLock).default([]),
  provenance: z
    .object({
      source: z.enum(["url", "tokens", "css", "skill", "manual"]).default("manual"),
      origin: z.string().default(""),
      importedAt: z.string().optional(),
      screenshot: z.string().optional().describe("Asset path of the source page as imported"),
      confidence: z.record(z.string(), z.number()).default({}),
      notes: z.array(z.string()).default([]),
    })
    .default({ source: "manual", origin: "", confidence: {}, notes: [] }),
});
export type BrandKit = z.infer<typeof BrandKit>;
export type BrandKitInput = z.input<typeof BrandKit>;
