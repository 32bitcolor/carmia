"use client";

import { BUNDLED_FONTS } from "@carmia/design";
import type { FontFace } from "@carmia/schema";
import { Check, ChevronDown, Loader2, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { facesFor } from "@carmia/brand";
import { chooseFontAction } from "@/app/brand/actions";
import type { LibraryFamily } from "@/lib/font-library";
import { libraryFaceCss } from "../brand/FontLibrary";

export type FontFallbackName = "sans" | "serif" | "mono";

/** A font choice: a built-in family, one from the organization's library, or a Google Fonts family (files fetched on pick). */
export interface FontChoice {
  family: string;
  fallback: FontFallbackName;
  source: "bundled" | "library" | "google";
  /** Library: every face of the family (the caller embeds only those it needs). */
  faces?: FontFace[];
}

const GENERIC: Record<FontFallbackName, string> = { sans: "sans-serif", serif: "serif", mono: "monospace" };
export const cssStack = (family: string, fallback: FontFallbackName = "sans") => `"${family}", ${GENERIC[fallback]}`;
/** A font family as people know it: "Inter Variable" → "Inter". */
export const fontName = (f: string) => f.replace(/ Variable$/, "");
const bundledFallback = (f: string): FontFallbackName => (/fraunces/i.test(f) ? "serif" : "sans");

/** The organization's font library, fetched once per page. */
let libraryCache: Promise<LibraryFamily[]> | null = null;
export function useFontLibrary(): LibraryFamily[] | null {
  const [fams, setFams] = useState<LibraryFamily[] | null>(null);
  useEffect(() => {
    libraryCache ??= fetch("/api/fonts")
      .then((r) => (r.ok ? r.json() : { families: [] }))
      .then((d: { families?: LibraryFamily[] }) => d.families ?? [])
      .catch(() => []);
    let live = true;
    void libraryCache.then((f) => live && setFams(f));
    return () => {
      live = false;
    };
  }, []);
  return fams;
}
/** After an upload, fetch the library again next time. */
export const refreshFontLibrary = () => (libraryCache = null);

export const libraryFaces = (f: LibraryFamily): FontFace[] => f.faces.map((x) => ({ family: f.name, src: x.src, weight: x.weight, style: x.style }));

/** The searchable fonts themselves: the organization's (drawn in their own faces), the built-in ones and Google Fonts. */
export function FontList({ value, busy, onPick, first }: { value?: string; busy: string; onPick: (c: FontChoice, name: string) => void; /** Choices above the fonts, while nothing is searched for. */ first?: ReactNode }) {
  const [q, setQ] = useState("");
  const [google, setGoogle] = useState<{ family: string; category: string }[]>([]);
  const library = useFontLibrary();

  useEffect(() => {
    if (q.trim().length < 2) return setGoogle([]);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/brand/fonts?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d: { results?: { family: string; category: string; bundled?: boolean }[] }) => setGoogle((d.results ?? []).filter((r) => !r.bundled)))
        .catch(() => {});
    }, 200);
    return () => (clearTimeout(t), ctl.abort());
  }, [q]);

  const s = q.trim().toLowerCase();
  const bundled = useMemo(() => BUNDLED_FONTS.filter((f) => f.toLowerCase().includes(s)), [s]);
  const lib = useMemo(() => (library ?? []).filter((f) => f.name.toLowerCase().includes(s)), [library, s]);
  const libCss = useMemo(() => libraryFaceCss(library ?? []), [library]);
  const googleOnly = google.filter((g) => !lib.some((l) => l.name.toLowerCase() === g.family.toLowerCase())).slice(0, 8);
  const pick = (c: FontChoice, name: string) => onPick(c, name);
  const opt = fontOption;
  const current = (f: string) => !!value && fontName(value).toLowerCase() === fontName(f).toLowerCase();
  return (
    <>
          <style>{libCss}</style>
          <div className="flex items-center gap-2 border-b border-line px-2.5">
            <Search size={14} className="text-ink-3" aria-hidden />
            <input autoFocus aria-label="Search fonts" className="h-9 min-w-0 flex-1 text-[13px] outline-none" placeholder="Search your fonts and Google Fonts" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="max-h-72 overflow-y-auto p-1">
            {!s && first}
            {lib.length > 0 && <p className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Your organization’s fonts</p>}
            {lib.map((f) => (
              <button key={f.id} type="button" disabled={!!busy} className={opt} onClick={() => pick({ family: f.name, fallback: f.fallback, source: "library", faces: libraryFaces(f) }, f.name)}>
                <span className="min-w-0 flex-1 truncate text-[16px]" style={{ fontFamily: cssStack(f.name, f.fallback) }}>
                  {f.name}
                </span>
                <span className="shrink-0 text-[11px] text-ink-3">{f.faces.length} styles</span>
                {current(f.name) && <Check size={14} className="text-accent" aria-hidden />}
              </button>
            ))}
            {bundled.length > 0 && <p className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Built in</p>}
            {bundled.map((f) => (
              <button key={f} type="button" disabled={!!busy} className={opt} onClick={() => pick({ family: f, fallback: bundledFallback(f), source: "bundled" }, f)}>
                <span className="min-w-0 flex-1 truncate text-[16px]" style={{ fontFamily: cssStack(f, bundledFallback(f)) }}>
                  {fontName(f)}
                </span>
                {current(f) && <Check size={14} className="text-accent" aria-hidden />}
              </button>
            ))}
            {googleOnly.length > 0 && <p className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Google Fonts (added to the course when picked)</p>}
            {googleOnly.map((g) => (
              <button key={g.family} type="button" disabled={!!busy} className={opt} onClick={() => pick({ family: g.family, fallback: g.category === "Serif" ? "serif" : g.category === "Monospace" ? "mono" : "sans", source: "google" }, g.family)}>
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{g.family}</span>
                <span className="shrink-0 text-[11px] text-ink-3">{busy === g.family ? "Adding…" : g.category}</span>
              </button>
            ))}
            {s.length > 0 && s.length < 2 && <p className="px-2.5 py-2 text-[12px] text-ink-3">Type another letter to search Google Fonts.</p>}
            {!lib.length && !bundled.length && !googleOnly.length && s.length >= 2 && <p className="px-2.5 py-2 text-[12.5px] text-ink-3">No fonts match.</p>}
          </div>
          <a href="/brand/fonts" target="_blank" rel="noopener" className="block border-t border-line px-3 py-2 text-[12px] font-semibold text-accent hover:bg-canvas">
            Upload your own fonts in the font library <span className="sr-only">(opens in a new tab)</span>
          </a>
    </>
  );
}
export const fontOption = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none disabled:opacity-50";

/** The files one use of a choice needs: from the library (just those), or Google Fonts (kept on this server from now on). */
export async function facesOf(c: FontChoice, use: "heading" | "body" | "ui", weight: number): Promise<FontFace[]> {
  if (c.source === "library") return facesFor(c.faces ?? [], use, weight);
  if (c.source === "google") {
    const r = await chooseFontAction(c.family, use === "heading" ? "heading" : "body", weight);
    if (!r.ok) throw new Error(r.error);
    return r.font.faces;
  }
  return [];
}

/**
 * A font picker: a button showing the current family in itself, opening a searchable list of the
 * built-in families, the organization's fonts (drawn in their own faces) and Google Fonts.
 */
export function FontSelect({ label, value, fallback, onPick, disabled, allowDefault, defaultLabel }: { label: string; value?: string; fallback?: FontFallbackName; onPick: (c: FontChoice | null) => void | Promise<void>; disabled?: boolean; allowDefault?: boolean; defaultLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = async (c: FontChoice | null, name: string) => {
    setBusy(name);
    try {
      await onPick(c);
      setOpen(false);
    } finally {
      setBusy("");
    }
  };

  return (
    <div ref={root} className="relative">
      <p id={`${id}-l`} className="mb-1 text-[12px] font-semibold text-ink-2">
        {label}
      </p>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-l ${id}-v`}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-full items-center gap-2 rounded-lg border border-line bg-white px-3 text-left transition hover:border-ink-3/40 disabled:opacity-60"
      >
        <span id={`${id}-v`} className="min-w-0 flex-1 truncate text-[15px]" style={{ fontFamily: value ? cssStack(value, fallback) : undefined }}>
          {value ? fontName(value) : defaultLabel ?? "Theme default"}
        </span>
        {busy ? <Loader2 size={15} className="animate-spin text-ink-3" /> : <ChevronDown size={15} className="text-ink-3" aria-hidden />}
      </button>
      {open && (
        <div role="dialog" aria-label={`Choose ${label.toLowerCase()}`} className="absolute top-full right-0 left-0 z-30 mt-1 overflow-hidden rounded-xl border border-line bg-white shadow-xl" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          <FontList
            value={value}
            busy={busy}
            onPick={(c, name) => void pick(c, name)}
            first={
              allowDefault && (
                <button type="button" className={`${fontOption} text-[13px]`} onClick={() => pick(null, "default")}>
                  <span className="flex-1">{defaultLabel ?? "Theme default"}</span>
                  {!value && <Check size={14} className="text-accent" aria-hidden />}
                </button>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
