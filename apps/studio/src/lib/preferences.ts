/** Personal interface preferences (stored on the user as JSON). Safe to import anywhere. */
export interface Preferences {
  /** "system" follows the device's reduced-motion setting; "always" turns editor animations off. */
  reduceMotion: "system" | "always";
  /** Keyboard shortcut hints under the lesson canvas. */
  shortcutHints: boolean;
  /** Selecting a block opens its settings panel. */
  openSettingsOnSelect: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = { reduceMotion: "system", shortcutHints: true, openSettingsOnSelect: true };

export function readPreferences(raw: unknown): Preferences {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Preferences>;
  return {
    reduceMotion: p.reduceMotion === "always" ? "always" : "system",
    shortcutHints: typeof p.shortcutHints === "boolean" ? p.shortcutHints : DEFAULT_PREFERENCES.shortcutHints,
    openSettingsOnSelect: typeof p.openSettingsOnSelect === "boolean" ? p.openSettingsOnSelect : DEFAULT_PREFERENCES.openSettingsOnSelect,
  };
}
