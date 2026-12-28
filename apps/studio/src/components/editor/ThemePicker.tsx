"use client";

import { replaceTheme, type Y } from "@carmia/collab";
import { PRESETS } from "@carmia/design";
import type { FontFace, ThemeSettings } from "@carmia/schema";
import { Loader2, Lock, RefreshCw } from "lucide-react";
import { useState, memo } from "react";

export interface KitOption {
  id: string;
  name: string;
  version: number;
  /** New courses start with it. */
  isDefault?: boolean;
  /** Logo for light backgrounds (or any logo), for kit cards. */
  logo?: string;
  /** Primary, secondary, accent, neutral (those it has). */
  colors?: string[];
  /** Color of headings and titles, if the kit has one. */
  headingColor?: string;
  heading?: { family: string; weight?: number; fallback: string };
  body?: { family: string; fallback: string };
  /** Font files of the kit's heading and body fonts (to draw its card in them). */
  faces?: FontFace[];
  mode?: "light" | "dark";
  locked?: boolean;
}

/** Apply a starter theme or a brand kit to the course (live for everyone). Keeps the course's own swatches. */
export function useThemeChoice(doc: Y.Doc, onError: (e: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const applyKit = async (id: string) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/brand/${id}`);
      const d = (await r.json()) as { theme: ThemeSettings; logo?: object; error?: string };
      if (!r.ok) throw new Error(d.error ?? "Couldn't load the brand kit.");
      replaceTheme(doc, d.theme, d.logo ? { logo: d.logo as never } : undefined);
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };
  const applyPreset = (preset: string, keep?: Pick<ThemeSettings, "swatches">) => {
    try {
      replaceTheme(doc, { preset, brand: {}, fonts: [], ...(keep?.swatches?.length && { swatches: keep.swatches }) });
    } catch (e) {
      onError(e);
    }
  };
  return { busy, applyKit, applyPreset };
}

/** The course's brand kit has changed since it was applied: bring the course up to date. Nothing otherwise. */
export const SyncBrand = memo(function SyncBrand({ className = "", doc, theme, kits, onError }: { className?: string; doc: Y.Doc; theme: ThemeSettings; kits: KitOption[]; onError: (e: unknown) => void }) {
  const { busy, applyKit } = useThemeChoice(doc, onError);
  const latest = kits.find((k) => k.id === theme.kit?.id);
  if (!latest || !theme.kit || latest.version <= theme.kit.version) return null;
  return (
    <button className={`btn-ghost h-8 shrink-0 px-2 text-[12.5px] text-accent ${className}`} onClick={() => applyKit(latest.id)} disabled={busy} title={`${latest.name} was updated. Apply the latest version.`}>
      <RefreshCw size={14} /> Sync brand
    </button>
  );
});

/**
 * Starter themes and the organization's brand kits in one menu. Picking a kit
 * snapshots it into the course (live for everyone); a locked kit can't be
 * swapped out here, only synced to its newest version.
 */
/** Memoized: its props (the theme included, via structural sharing) don't change while typing. */
export const ThemePicker = memo(function ThemePicker({ doc, theme, kits, readOnly, onError }: { doc: Y.Doc; theme: ThemeSettings; kits: KitOption[]; readOnly: boolean; onError: (e: unknown) => void }) {
  const { busy, applyKit, applyPreset } = useThemeChoice(doc, onError);
  const locked = (theme.kit?.locks.length ?? 0) > 0;
  const latest = kits.find((k) => k.id === theme.kit?.id);

  const onChange = (value: string) => {
    if (value.startsWith("kit:")) return void applyKit(value.slice(4));
    applyPreset(value, theme);
  };

  return (
    <div className="flex items-center gap-1.5">
      {!readOnly && <SyncBrand doc={doc} theme={theme} kits={kits} onError={onError} />}
      <span className="relative flex items-center max-sm:flex-1">
        {locked && <Lock size={12} className="pointer-events-none absolute left-2.5 text-ink-3" aria-hidden />}
        <select
          aria-label="Theme"
          title={locked ? `Locked by the ${theme.kit!.name} brand kit` : undefined}
          className={`field h-8 w-44 py-0 max-lg:w-32 max-sm:w-full ${locked ? "pl-7" : ""}`}
          value={theme.kit ? `kit:${theme.kit.id}` : theme.preset}
          disabled={readOnly || locked || busy}
          onChange={(e) => onChange(e.target.value)}
        >
          {kits.length > 0 && (
            <optgroup label="Brand kits">
              {kits.map((k) => (
                <option key={k.id} value={`kit:${k.id}`}>
                  {k.name}
                </option>
              ))}
            </optgroup>
          )}
          {theme.kit && !latest && <option value={`kit:${theme.kit.id}`}>{theme.kit.name} (deleted kit)</option>}
          <optgroup label="Starter themes">
            {Object.values(PRESETS).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>
        {busy && <Loader2 size={14} className="absolute -right-5 animate-spin text-ink-3" />}
      </span>
    </div>
  );
});
