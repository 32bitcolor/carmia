"use client";

import { COLOR_PRESETS, contrast, PRESETS, type ThemeTokens } from "@carmia/design";
import type { ThemeSettings } from "@carmia/schema";
import { Check, Lock, Moon, Plus, ShieldCheck, Sun, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Seg } from "../editor/design-sections";

const HEX = /^#[0-9a-f]{6}$/i;

/** A hex text field that commits valid colors only (Enter or leaving the field). */
function HexInput({ label, value, onCommit, disabled, placeholder = "#rrggbb" }: { label: string; value?: string; onCommit: (hex: string | undefined) => void; disabled?: boolean; placeholder?: string }) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  const commit = () => {
    const v = text.trim().toLowerCase();
    const hex = /^[0-9a-f]{6}$/.test(v) ? `#${v}` : v;
    if (HEX.test(hex)) onCommit(hex);
    else if (!v) onCommit(undefined);
    else setText(value ?? "");
  };
  return (
    <input aria-label={label} disabled={disabled} className="h-8 w-[96px] rounded-md border border-control bg-white px-2 font-mono text-[12.5px] uppercase outline-none focus:border-accent focus:ring-2 focus:ring-accent/15" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
  );
}

/** A native color well with a visible swatch. */
function Well({ label, value, onChange, disabled }: { label: string; value: string; onChange: (hex: string) => void; disabled?: boolean }) {
  return (
    <label className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-md shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" style={{ background: value }}>
      <span className="sr-only">{label}</span>
      <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/**
 * Colors: the theme color (presets or any color), an accent, light or dark appearance, the text on the
 * theme color, and the brand colors every color
 * picker offers.
 */
export function ColorsSection({ theme, tokens, at, locked, modeLocked }: { theme: ThemeSettings; tokens: ThemeTokens; at: (path: (string | number)[], value: unknown) => void; locked: boolean; modeLocked: boolean }) {
  const preset = PRESETS[theme.preset] ?? PRESETS.meridian!;
  const primary = (theme.brand.primary ?? preset.primary).toLowerCase();
  const brand = tokens.surfaces.brand;
  const ratio = contrast(brand.fill, brand.bg);
  const moved = tokens.adjustments.includes("brand.bg");
  const swatches = theme.swatches ?? [];
  const [adding, setAdding] = useState("#2f5bea");
  const setPrimary = (hex: string | undefined) => at(["theme", "brand", "primary"], hex);

  return (
    <div className={`space-y-6 ${locked ? "" : ""}`}>
      {locked && (
        <p className="flex items-start gap-2 rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-ink-2">
          <Lock size={14} className="mt-0.5 shrink-0" /> Colors are locked by the {theme.kit?.name} brand kit.
        </p>
      )}
      <fieldset disabled={locked} className="space-y-2.5 disabled:opacity-60">
        <legend className="mb-2 text-[13px] font-bold">Theme color</legend>
        <div role="radiogroup" aria-label="Theme color" className="grid grid-cols-4 gap-2">
          {COLOR_PRESETS.map((c) => {
            const on = primary === c.hex;
            return (
              <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => setPrimary(c.hex)} className="group flex flex-col items-center gap-1 rounded-lg p-1 text-[11.5px] font-medium text-ink-2 hover:bg-black/[0.03]">
                <span className={`grid size-9 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] transition group-hover:scale-105 ${on ? "ring-2 ring-accent ring-offset-2" : ""}`} style={{ background: c.hex }}>
                  {on && <Check size={15} className="text-white drop-shadow" aria-hidden />}
                </span>
                {c.name}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Well label="Custom theme color" value={primary} onChange={setPrimary} />
          <HexInput label="Theme color hex" value={primary} onCommit={(h) => setPrimary(h)} />
          <span className="text-[12px] text-ink-3">{COLOR_PRESETS.some((c) => c.hex === primary) ? "Or pick any color" : "Custom color"}</span>
          {theme.brand.primary && !theme.kit && (
            <button type="button" className="ml-auto text-[12px] text-ink-3 hover:text-ink" onClick={() => setPrimary(undefined)}>
              Reset
            </button>
          )}
        </div>
      </fieldset>

      <fieldset disabled={locked} className="space-y-2 disabled:opacity-60">
        <legend className="mb-2 text-[13px] font-bold">Accent color</legend>
        <div className="flex items-center gap-2">
          <Well label="Accent color" value={(theme.brand.accent ?? tokens.palettes.accent[500]).toLowerCase()} onChange={(h) => at(["theme", "brand", "accent"], h)} />
          <HexInput label="Accent color hex" value={theme.brand.accent} placeholder="Automatic" onCommit={(h) => at(["theme", "brand", "accent"], h)} />
          {theme.brand.accent && (
            <button type="button" className="text-[12px] text-ink-3 hover:text-ink" onClick={() => at(["theme", "brand", "accent"], undefined)}>
              Use automatic
            </button>
          )}
        </div>
        <p className="text-[11.5px] leading-snug text-ink-3">Small touches of color: markers, highlights and some block details.</p>
      </fieldset>

      <fieldset disabled={locked} className="space-y-2 disabled:opacity-60">
        <legend className="mb-2 text-[13px] font-bold">Heading color</legend>
        <div className="flex items-center gap-2">
          <Well label="Heading color" value={(theme.brand.headingColor ?? tokens.surfaces.page.fgHeading).toLowerCase()} onChange={(h) => at(["theme", "brand", "headingColor"], h)} />
          <HexInput label="Heading color hex" value={theme.brand.headingColor} placeholder="Automatic" onCommit={(h) => at(["theme", "brand", "headingColor"], h)} />
          {theme.brand.headingColor && (
            <button type="button" className="text-[12px] text-ink-3 hover:text-ink" onClick={() => at(["theme", "brand", "headingColor"], undefined)}>
              Use automatic
            </button>
          )}
        </div>
        <p className="text-[11.5px] leading-snug text-ink-3">
          {tokens.adjustments.includes("page.fgHeading") && theme.brand.headingColor ? "Changed a little on the page so headings can be read." : "Headings and titles. Where a background would make it hard to read, Carmia adjusts it."}
        </p>
      </fieldset>

      <fieldset disabled={locked} className="space-y-2 disabled:opacity-60">
        <legend className="mb-2 text-[13px] font-bold">Text on the theme color</legend>
        <Seg label="Contrast" value={theme.brand.contrast ?? "auto"} onChange={(v) => at(["theme", "brand", "contrast"], v === "auto" ? undefined : v)} options={[{ id: "auto", label: "Auto" }, { id: "light", label: "Light text" }, { id: "dark", label: "Dark text" }]} />
        <div className="flex items-center gap-3 rounded-lg border border-line p-2.5">
          <span className="grid h-11 w-24 shrink-0 place-items-center rounded-md text-[13px] font-bold" style={{ background: brand.bg, color: brand.fill }}>
            Start course
          </span>
          <span className="min-w-0 text-[12px] leading-snug text-ink-2">
            <span className="flex items-center gap-1 font-semibold text-emerald-800">
              <ShieldCheck size={13} aria-hidden /> {ratio.toFixed(1)}:1, passes WCAG AA
            </span>
            {moved ? `The theme color was ${theme.brand.contrast === "light" ? "deepened" : "lightened"} slightly on bands and buttons so this text reads.` : "Used on brand bands, buttons and the menu’s highlights."}
          </span>
        </div>
      </fieldset>

      <fieldset disabled={modeLocked} className="space-y-2 disabled:opacity-60">
        <legend className="mb-2 text-[13px] font-bold">Appearance</legend>
        <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-2 gap-2">
          {(["light", "dark"] as const).map((m) => {
            const on = tokens.mode === m;
            return (
              <button key={m} type="button" role="radio" aria-checked={on} onClick={() => at(["theme", "mode"], m === preset.mode ? undefined : m)} className={`flex h-10 items-center justify-center gap-2 rounded-lg border text-[13px] font-semibold transition ${on ? "border-accent bg-accent/5 ring-2 ring-accent/25" : "border-line hover:border-ink-3/40"}`}>
                {m === "light" ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />} {m === "light" ? "Light" : "Dark"}
              </button>
            );
          })}
        </div>
        <p className="text-[11.5px] leading-snug text-ink-3">How the course opens. Learners can still switch in the player.</p>
      </fieldset>

      <fieldset disabled={locked} className="space-y-2 disabled:opacity-60">
        <legend className="mb-1 text-[13px] font-bold">Brand colors</legend>
        <p className="text-[11.5px] leading-snug text-ink-3">Offered in every color picker in this course, one click away.{theme.kit ? " They came from the brand kit." : ""}</p>
        <ul className="flex flex-wrap gap-1.5" aria-label="Brand colors">
          {swatches.map((hex) => (
            <li key={hex} className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-white pr-1 pl-1">
              <span className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]" style={{ background: hex }} />
              <span className="font-mono text-[11.5px] uppercase text-ink-2">{hex}</span>
              <button type="button" aria-label={`Remove ${hex}`} className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-black/5 hover:text-ink" onClick={() => at(["theme", "swatches"], swatches.filter((s) => s !== hex))}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
        {swatches.length < 24 && (
          <div className="flex items-center gap-2">
            <Well label="New brand color" value={adding} onChange={setAdding} />
            <HexInput label="New brand color hex" value={adding} onCommit={(h) => h && setAdding(h)} />
            <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={() => !swatches.includes(adding) && at(["theme", "swatches"], [...swatches, adding])}>
              <Plus size={14} /> Add
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}
