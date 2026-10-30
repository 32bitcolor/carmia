import { PRESETS } from "@courseforge/design";
import type { MotionPersonality, ThemeSettings } from "@courseforge/schema";
import { useState } from "react";

/**
 * Phase-0 review tool (?review in the URL): switch preset, mode, motion
 * personality and brand colour live. Not part of the learner experience.
 */
export function ReviewToolbar({ value, onChange, adjustments }: { value: ThemeSettings; onChange: (v: Partial<ThemeSettings>) => void; adjustments: string[] }) {
  const [open, setOpen] = useState(true);
  const [state, setState] = useState<Partial<ThemeSettings>>({});
  const set = (patch: Partial<ThemeSettings>) => {
    const next = { ...state, ...patch, brand: { ...state.brand, ...patch.brand } };
    setState(next);
    onChange(next);
  };
  const preset = PRESETS[value.preset]!;
  return (
    <div className="cf-review" data-open={open || undefined}>
      <button className="cf-review__toggle" onClick={() => setOpen((o) => !o)}>
        {open ? "×" : "Theme"}
      </button>
      {open && (
        <div className="cf-review__body">
          <label>
            Preset
            <select value={value.preset} onChange={(e) => set({ preset: e.target.value, mode: undefined, motion: undefined, brand: { primary: undefined } })}>
              {Object.values(PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mode
            <select value={value.mode ?? preset.mode} onChange={(e) => set({ mode: e.target.value as "light" | "dark" })}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Motion
            <select value={value.motion ?? preset.motion} onChange={(e) => set({ motion: e.target.value as MotionPersonality })}>
              {["calm", "crisp", "playful", "cinematic"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            Brand
            <input type="color" value={value.brand.primary ?? preset.primary} onChange={(e) => set({ brand: { primary: e.target.value } })} />
          </label>
          <p className="cf-review__note" title={adjustments.join("\n")}>
            {adjustments.length} contrast fixes
          </p>
        </div>
      )}
    </div>
  );
}
