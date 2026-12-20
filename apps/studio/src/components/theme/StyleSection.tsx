"use client";

import { fontFaceCss, PRESETS, resolveTheme, type ThemeTokens } from "@carmia/design";
import type { ThemeSettings } from "@carmia/schema";
import { Check, ExternalLink, Loader2, Lock, RefreshCw, Star } from "lucide-react";
import { useMemo } from "react";
import type { KitOption } from "../editor/ThemePicker";

const display = (f: string) => f.replace(/ Variable$/, "");
const stack = (t: ThemeTokens, which: "heading" | "body") => `"${t.fonts[which].family}", ${t.fonts[which].fallback}`;

/** A miniature course cover in a theme's own colors and fonts. */
export function MiniCover({ t, logo }: { t: ThemeTokens; logo?: string }) {
  const p = t.palettes.primary;
  const page = t.surfaces.page;
  return (
    <span className="relative flex aspect-[16/9] overflow-hidden" style={{ background: page.bg }} aria-hidden>
      <span className="w-[44%] shrink-0" style={{ background: `linear-gradient(150deg, ${p[200]} 0%, ${p[400]} 55%, ${p[700]} 100%)` }} />
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-[5%] px-[7%]">
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="h-3 w-auto max-w-[60%] object-contain object-left" />
        )}
        <span className="truncate text-[17px] leading-none" style={{ fontFamily: stack(t, "heading"), fontWeight: t.fonts.heading.headingWeight ?? 700, color: page.fgHeading }}>
          Aa Bb
        </span>
        <span className="truncate text-[9px] leading-tight" style={{ fontFamily: stack(t, "body"), color: page.fgMuted }}>
          Lessons, stories and checks
        </span>
        <span className="mt-0.5 h-3 w-10 rounded-full" style={{ background: page.fill, borderRadius: t.radius.sm * 2 }} />
      </span>
    </span>
  );
}

function Card({ selected, onPick, disabled, title, children, badges }: { selected: boolean; onPick: () => void; disabled?: boolean; title: string; children: React.ReactNode; badges?: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onPick}
      className={`group overflow-hidden rounded-xl border bg-white text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${selected ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-ink-3/40 hover:shadow-sm"}`}
    >
      {children}
      <span className="flex items-center gap-1.5 border-t border-line px-2.5 py-2">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{title}</span>
        {badges}
        {selected && <Check size={14} className="shrink-0 text-accent" aria-hidden />}
      </span>
    </button>
  );
}

/**
 * Themes and kits: the organization's brand kits and the starter themes, as cards drawn in their own
 * colors and fonts. Picking one restyles the course for everyone at once.
 */
export function StyleSection({ theme, kits, busy, locked, onKit, onPreset, canManageKits }: { theme: ThemeSettings; kits: KitOption[]; busy: boolean; locked: boolean; onKit: (id: string) => void; onPreset: (id: string) => void; canManageKits: boolean }) {
  const kitTokens = useMemo(
    () =>
      kits.map((k) => {
        const [primary, secondary, accent, neutral] = k.colors ?? [];
        return resolveTheme({ preset: "meridian", mode: k.mode, brand: { primary, secondary, accent, neutral, headingFont: k.heading?.family, bodyFont: k.body?.family, headingWeight: k.heading?.weight, headingFallback: k.heading?.fallback as never, bodyFallback: k.body?.fallback as never } });
      }),
    [kits],
  );
  const presetTokens = useMemo(() => Object.values(PRESETS).map((p) => resolveTheme({ preset: p.id })), []);
  const faces = useMemo(() => kits.flatMap((k) => k.faces ?? []).map(fontFaceCss).join("\n"), [kits]);
  const current = kits.find((k) => k.id === theme.kit?.id);
  const stale = !!(current && theme.kit && current.version > theme.kit.version);

  return (
    <div className="space-y-6">
      <style>{faces}</style>
      {locked && (
        <p className="flex items-start gap-2 rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-ink-2">
          <Lock size={14} className="mt-0.5 shrink-0" /> This course is locked to the {theme.kit?.name} brand kit, so its theme can’t be swapped. You can still update it to the kit’s latest version.
        </p>
      )}
      {stale && (
        <div className="flex items-center gap-3 rounded-xl border border-accent/30 bg-accent/5 px-3 py-2.5">
          <RefreshCw size={16} className="shrink-0 text-accent" aria-hidden />
          <p className="min-w-0 flex-1 text-[12.5px]">
            <strong>{current!.name}</strong> was updated since it was applied here.
          </p>
          <button type="button" className="btn-primary h-8 text-[12.5px]" disabled={busy} onClick={() => onKit(current!.id)}>
            {busy && <Loader2 size={13} className="animate-spin" />} Update
          </button>
        </div>
      )}

      <section aria-labelledby="ts-kits" className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id="ts-kits" className="text-[13px] font-bold">
            Brand kits
          </h3>
          <a href="/brand" target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:underline">
            {canManageKits ? "Manage brands" : "See brands"} <ExternalLink size={12} aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
        {kits.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-ink-3">No brand kits yet. Make one from your website under Brand kits, and it shows here.</p>
        ) : (
          <div role="radiogroup" aria-labelledby="ts-kits" className="grid grid-cols-2 gap-2.5">
            {kits.map((k, i) => (
              <Card
                key={k.id}
                title={k.name}
                selected={theme.kit?.id === k.id}
                disabled={busy || (locked && theme.kit?.id !== k.id)}
                onPick={() => onKit(k.id)}
                badges={
                  <>
                    {k.isDefault && <Star size={12} className="shrink-0 fill-amber-400 text-amber-500" aria-label="Applied by default to new courses" />}
                    {k.locked && <Lock size={12} className="shrink-0 text-ink-3" aria-label="Locked kit" />}
                  </>
                }
              >
                <MiniCover t={kitTokens[i]!} logo={k.logo} />
                <span className="flex h-1.5">
                  {(k.colors ?? []).map((c) => (
                    <span key={c} className="flex-1" style={{ background: c }} />
                  ))}
                </span>
                <span className="block truncate px-2.5 pt-1.5 text-[11px] text-ink-3">
                  {display(k.heading?.family ?? "")}
                  {k.body && k.body.family !== k.heading?.family && ` + ${display(k.body.family)}`}
                </span>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="ts-themes" className="space-y-2.5">
        <h3 id="ts-themes" className="text-[13px] font-bold">
          Starter themes
        </h3>
        <div role="radiogroup" aria-labelledby="ts-themes" className="grid grid-cols-2 gap-2.5">
          {Object.values(PRESETS).map((p, i) => (
            <Card key={p.id} title={p.name} selected={!theme.kit && theme.preset === p.id} disabled={busy || locked} onPick={() => onPreset(p.id)}>
              <MiniCover t={presetTokens[i]!} />
              <span className="line-clamp-2 block px-2.5 pt-1.5 text-[11px] leading-snug text-ink-3">{p.description}</span>
            </Card>
          ))}
        </div>
        <p className="text-[11.5px] leading-snug text-ink-3">A starter theme sets the layout style, colors and fonts. Change any of them in Colors and Fonts.</p>
      </section>
    </div>
  );
}
