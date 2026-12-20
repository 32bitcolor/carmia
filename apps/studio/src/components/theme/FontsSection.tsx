"use client";

import { facesFor } from "@carmia/brand";
import { fontFaceCss, FONT_PAIRINGS, usedFaces, type ThemeTokens } from "@carmia/design";
import type { FontFace, ThemeSettings } from "@carmia/schema";
import { Check, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { chooseFontAction } from "@/app/brand/actions";
import { Seg } from "../editor/design-sections";
import { libraryFaceCss } from "../brand/FontLibrary";
import { cssStack, FontSelect, libraryFaces, useFontLibrary, type FontChoice, type FontFallbackName } from "./FontSelect";

type Use = "heading" | "body" | "ui";
const display = (f: string) => f.replace(/ Variable$/, "");
const same = (a?: string, b?: string) => !!a && !!b && display(a).toLowerCase() === display(b).toLowerCase();
const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

/**
 * Fonts: recommended pairings drawn in their own fonts, then heading, body and interface pickers over the
 * built-in families, the organization's font library and Google Fonts. A course embeds only the weights
 * and styles each use needs.
 */
export function FontsSection({ theme, tokens, set, at, locked, onError }: { theme: ThemeSettings; tokens: ThemeTokens; set: (patch: Record<string, unknown>) => void; at: (path: (string | number)[], value: unknown) => void; locked: boolean; onError: (e: unknown) => void }) {
  const library = useFontLibrary();
  const [busy, setBusy] = useState(false);
  const css = useMemo(() => [libraryFaceCss(library ?? []), ...theme.fonts.map(fontFaceCss)].join("\n"), [library, theme.fonts]);
  const heading = tokens.fonts.heading;
  const body = tokens.fonts.body;
  const ui = theme.brand.uiFont;
  const headingWeight = heading.headingWeight ?? 700;
  const fallbackOf = (f: { fallback: string }): FontFallbackName => (/serif/.test(f.fallback) && !/sans/.test(f.fallback) ? "serif" : /monospace/.test(f.fallback) ? "mono" : "sans");

  /** Faces for one use of a choice: from the library (just what's needed) or Google Fonts (self-hosted now). */
  const facesOf = async (c: FontChoice, use: Use, weight: number): Promise<FontFace[]> => {
    if (c.source === "library") return facesFor(c.faces ?? [], use, weight);
    if (c.source === "google") {
      const r = await chooseFontAction(c.family, use === "heading" ? "heading" : "body", weight);
      if (!r.ok) throw new Error(r.error);
      return r.font.faces;
    }
    return [];
  };

  /** Apply new fonts for some uses; files no use needs any more are dropped. */
  const apply = async (changes: Partial<Record<Use, { choice: FontChoice | null; weight?: number }>>) => {
    setBusy(true);
    try {
      const brand: Record<string, unknown> = {};
      let added: FontFace[] = [];
      const next: Record<Use, string | undefined> = { heading: heading.family, body: body.family, ui };
      for (const use of ["heading", "body", "ui"] as const) {
        const ch = changes[use];
        if (!ch) continue;
        const key = use === "heading" ? "heading" : use === "body" ? "body" : "ui";
        if (!ch.choice) {
          brand[`${key}Font`] = undefined;
          brand[`${key}Fallback`] = undefined;
          next[use] = use === "ui" ? undefined : next[use];
          continue;
        }
        const w = ch.weight ?? (use === "heading" ? headingWeight : 400);
        added = [...added, ...(await facesOf(ch.choice, use, w))];
        brand[`${key}Font`] = ch.choice.family;
        brand[`${key}Fallback`] = ch.choice.fallback;
        if (use === "heading") brand.headingWeight = w;
        next[use] = ch.choice.family;
      }
      const all = [...theme.fonts, ...added].filter((f, i, arr) => arr.findIndex((x) => x.src === f.src) === i);
      set({ theme: { brand, fonts: usedFaces(all, [next.heading, next.body, next.ui]) } });
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };

  const libChoice = (name: string): FontChoice | null => {
    const f = library?.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return f ? { family: f.name, fallback: f.fallback, source: "library", faces: libraryFaces(f) } : null;
  };
  const bundled = (family: string, fallback: "sans" | "serif"): FontChoice => ({ family, fallback, source: "bundled" });

  const libPairings = (library ?? []).slice(0, 4).map((f) => ({ id: `lib-${f.id}`, name: f.name, mood: "Your font", heading: { family: f.name, weight: 700, fallback: f.fallback }, body: { family: f.name, fallback: f.fallback } }));

  return (
    <div className="space-y-6">
      <style>{css}</style>
      {locked && (
        <p className="flex items-start gap-2 rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-ink-2">
          <Lock size={14} className="mt-0.5 shrink-0" /> Fonts are locked by the {theme.kit?.name} brand kit.
        </p>
      )}
      <section aria-labelledby="tf-pairs" className="space-y-2.5">
        <h3 id="tf-pairs" className="text-[13px] font-bold">
          Recommended pairings
        </h3>
        <div role="radiogroup" aria-labelledby="tf-pairs" className="grid grid-cols-2 gap-2">
          {[...libPairings, ...FONT_PAIRINGS].map((p) => {
            const on = same(heading.family, p.heading.family) && same(body.family, p.body.family) && (!p.id.startsWith("lib-") || true);
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${p.name}: ${display(p.heading.family)} and ${display(p.body.family)}`}
                disabled={locked || busy}
                onClick={() =>
                  void apply({
                    heading: { choice: p.id.startsWith("lib-") ? libChoice(p.heading.family) : bundled(p.heading.family, p.heading.fallback as "sans" | "serif"), weight: p.heading.weight },
                    body: { choice: p.id.startsWith("lib-") ? libChoice(p.body.family) : bundled(p.body.family, p.body.fallback as "sans" | "serif") },
                  })
                }
                className={`relative rounded-xl border bg-white p-3 text-left transition disabled:opacity-60 ${on ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-ink-3/40 hover:shadow-sm"}`}
              >
                {on && <Check size={14} className="absolute top-2.5 right-2.5 text-accent" aria-hidden />}
                <span className="block truncate pr-4 text-[20px] leading-tight" style={{ fontFamily: cssStack(p.heading.family, p.heading.fallback as FontFallbackName), fontWeight: p.heading.weight }}>
                  {p.name}
                </span>
                <span className="mt-1 line-clamp-2 block text-[12px] leading-snug text-ink-2" style={{ fontFamily: cssStack(p.body.family, p.body.fallback as FontFallbackName) }}>
                  {p.mood}. Body text reads like this.
                </span>
                <span className="mt-1.5 block truncate text-[10.5px] text-ink-3">
                  {display(p.heading.family)}
                  {!same(p.heading.family, p.body.family) && ` + ${display(p.body.family)}`}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <fieldset disabled={locked} className="space-y-3 disabled:opacity-60">
        <legend className="mb-2 text-[13px] font-bold">Fonts</legend>
        <div className="grid grid-cols-[minmax(0,1fr)_88px] items-end gap-2">
          <FontSelect label="Headings" value={heading.family} fallback={fallbackOf(heading)} disabled={locked || busy} onPick={(c) => (c ? apply({ heading: { choice: c } }) : undefined)} />
          <div>
            <label htmlFor="tf-weight" className="mb-1 block text-[12px] font-semibold text-ink-2">
              Weight
            </label>
            <select
              id="tf-weight"
              className="field h-10 px-2 text-[13px]"
              value={WEIGHTS.includes(headingWeight) ? headingWeight : 700}
              disabled={locked || busy}
              onChange={(e) => {
                const w = Number(e.target.value);
                const lib = libChoice(heading.family);
                if (lib) void apply({ heading: { choice: lib, weight: w } });
                else at(["theme", "brand", "headingWeight"], w);
              }}
            >
              {WEIGHTS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
        </div>
        <FontSelect label="Body text" value={body.family} fallback={fallbackOf(body)} disabled={locked || busy} onPick={(c) => (c ? apply({ body: { choice: c } }) : undefined)} />
        <FontSelect label="Buttons, menus and labels" value={ui} fallback={theme.brand.uiFallback} allowDefault defaultLabel={`Same as body text (${display(body.family)})`} disabled={locked || busy} onPick={(c) => apply({ ui: { choice: c } })} />
        <div className="rounded-lg border border-line p-3" aria-hidden>
          <p className="truncate text-[22px] leading-tight" style={{ fontFamily: cssStack(heading.family, fallbackOf(heading)), fontWeight: headingWeight }}>
            Meetings that matter
          </p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2" style={{ fontFamily: cssStack(body.family, fallbackOf(body)) }}>
            Good meetings start with a reason to meet. <em>Agree the outcome first</em>, then <strong>invite only the people who shape it</strong>.
          </p>
          <span className="mt-2 inline-block rounded-md bg-ink px-2.5 py-1 text-[12px] font-semibold text-white" style={{ fontFamily: ui ? cssStack(ui, theme.brand.uiFallback) : cssStack(body.family, fallbackOf(body)) }}>
            Continue
          </span>
        </div>
      </fieldset>

      <Seg label="Text size" value={theme.textSize ?? "standard"} options={[{ id: "compact", label: "Compact" }, { id: "standard", label: "Standard" }, { id: "large", label: "Large" }]} onChange={(v) => at(["theme", "textSize"], v === "standard" ? undefined : v)} />
    </div>
  );
}
