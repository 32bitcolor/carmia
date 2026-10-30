import { PRESETS, prepareTheme, type PreparedTheme } from "@courseforge/design";
import type { MotionPersonality, ThemeSettings } from "@courseforge/schema";
import { useEffect, useState } from "react";

/**
 * Review tool (?review in the URL): switch preset, mode, motion personality
 * and brand colour live. Lazy-loaded, so the theme engine never ships to
 * learners. Not part of the learner experience.
 */
export function ReviewToolbar({ base, mode, onTheme }: { base: ThemeSettings; mode: "light" | "dark"; onTheme: (t: PreparedTheme | null) => void }) {
  const [open, setOpen] = useState(true);
  const [patch, setPatch] = useState<Partial<ThemeSettings>>({});
  const settings: ThemeSettings = { ...base, ...patch, brand: { ...base.brand, ...patch.brand } };
  const preset = PRESETS[settings.preset] ?? PRESETS.meridian!;
  const activeMode = settings.mode ?? mode;
  const theme = Object.keys(patch).length ? prepareTheme(settings, activeMode) : null;

  useEffect(() => {
    onTheme(theme);
  }, [JSON.stringify(patch), activeMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<ThemeSettings>) => setPatch((prev) => ({ ...prev, ...p, brand: { ...prev.brand, ...p.brand } }));
  return (
    <div className="cf-review" data-open={open || undefined}>
      <button className="cf-review__toggle" onClick={() => setOpen((o) => !o)}>
        {open ? "×" : "Theme"}
      </button>
      {open && (
        <div className="cf-review__body">
          <label>
            Preset
            <select value={settings.preset} onChange={(e) => set({ preset: e.target.value, motion: undefined, brand: { primary: undefined } })}>
              {Object.values(PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mode
            <select value={activeMode} onChange={(e) => set({ mode: e.target.value as "light" | "dark" })}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Motion
            <select value={settings.motion ?? preset.motion} onChange={(e) => set({ motion: e.target.value as MotionPersonality })}>
              {["calm", "crisp", "playful", "cinematic"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            Brand
            <input type="color" value={settings.brand.primary ?? preset.primary} onChange={(e) => set({ brand: { primary: e.target.value } })} />
          </label>
          {theme && (
            <p className="cf-review__note" title={theme.adjustments.join("\n")}>
              {theme.adjustments.length} contrast fixes
            </p>
          )}
        </div>
      )}
    </div>
  );
}
