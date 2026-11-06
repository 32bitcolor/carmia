import type { ThemeSettings } from "@courseforge/schema";
import { themeToCss } from "./css.ts";
import type { MotionTokens } from "./motion-tokens.ts";
import { resolveTheme } from "./theme.ts";

/** Everything the player needs to theme a course, with no colour maths at runtime. */
export interface PreparedTheme {
  mode: "light" | "dark";
  css: string;
  motion: MotionTokens;
  adjustments: string[];
}

export interface PreparedThemes {
  /** The mode the course opens in. */
  initial: "light" | "dark";
  light: PreparedTheme;
  dark: PreparedTheme;
}

export function prepareTheme(settings: Partial<ThemeSettings>, mode: "light" | "dark", backgrounds: string[] = []): PreparedTheme {
  const t = resolveTheme({ ...settings, mode }, backgrounds);
  return { mode, css: themeToCss(t), motion: t.motion, adjustments: t.adjustments };
}

/**
 * Precompute both modes so exported players can switch light/dark without
 * shipping the theme engine. Run at build/export time.
 */
export function prepareThemes(settings: Partial<ThemeSettings>, backgrounds: string[] = []): PreparedThemes {
  const initial = settings.mode ?? resolveTheme(settings).mode;
  return { initial, light: prepareTheme(settings, "light", backgrounds), dark: prepareTheme(settings, "dark", backgrounds) };
}
