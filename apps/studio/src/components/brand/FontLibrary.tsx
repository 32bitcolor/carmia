"use client";

import { fontFaceCss } from "@carmia/design";
import { AlertTriangle, Check, FileArchive, Loader2, Pencil, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { deleteFamilyAction, renameFamilyAction, setFamilyFallbackAction } from "@/app/brand/fonts/actions";
import type { LibraryFace, LibraryFamily } from "@/lib/font-library";
import { refreshFontLibrary } from "../theme/FontSelect";

const WEIGHT_NAMES: [number, string][] = [[100, "Thin"], [200, "ExtraLight"], [300, "Light"], [400, "Regular"], [500, "Medium"], [600, "SemiBold"], [700, "Bold"], [800, "ExtraBold"], [900, "Black"]];
const weightLabel = (w: number) => WEIGHT_NAMES.reduce((a, b) => (Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a))[1];
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ACCEPT = ".ttf,.otf,.woff,.woff2,.zip";

/** The CSS that loads every face of these families (for samples in the studio). */
export function libraryFaceCss(families: LibraryFamily[]): string {
  return families.flatMap((f) => f.faces.map((x) => fontFaceCss({ family: f.name, src: x.src, weight: x.weight, style: x.style }))).join("\n");
}

/** A face's label: "SemiBold Italic", or for a variable font "Variable 100–900". */
export function faceLabel(f: Pick<LibraryFace, "weight" | "style" | "variable"> & { subfamily?: string }): string {
  const [lo, hi] = f.weight.split(" ").map(Number);
  // The font's own name for the style ("Hairline", "SemiBold Italic") when it has a real one.
  if (f.subfamily && !(hi && hi !== lo) && !/^(regular|normal|roman|book)$/i.test(f.subfamily)) return f.subfamily;
  const base = hi && hi !== lo ? `Variable ${lo}–${hi}` : weightLabel(lo ?? 400);
  return f.style === "italic" ? (base === "Regular" ? "Italic" : `${base} Italic`) : base;
}

type Progress = { name: string; state: "waiting" | "working" | "done" | "error"; note?: string };

/** The organization's font library: upload families (files or a zip), see every style, rename, delete. */
export function FontLibrary({ initial, canManage }: { initial: LibraryFamily[]; canManage: boolean }) {
  const router = useRouter();
  const [families, setFamilies] = useState(initial);
  const [license, setLicense] = useState(false);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [summary, setSummary] = useState<{ text: string; error?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const css = useMemo(() => libraryFaceCss(families), [families]);
  // Font pickers keep the library for as long as the tab lives: have them fetch it again after a visit here.
  useEffect(() => () => void refreshFontLibrary(), []);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    if (!license) return setSummary({ text: "First confirm that your license allows embedding these fonts in courses.", error: true });
    setBusy(true);
    setSummary(null);
    const list: Progress[] = files.map((f) => ({ name: f.name, state: "waiting" }));
    setProgress([...list]);
    let added = 0;
    const names = new Set<string>();
    const unconverted: string[] = [];
    // One file at a time: each is read and converted on the server.
    for (let i = 0; i < files.length; i++) {
      list[i] = { ...list[i]!, state: "working" };
      setProgress([...list]);
      const f = files[i]!;
      try {
        const r = await fetch(`/api/fonts?license=1&name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: f });
        const d = (await r.json()) as { error?: string; added?: number; families?: LibraryFamily[]; skipped?: { name: string; reason: string }[]; unconverted?: string[] };
        if (!r.ok) throw new Error(d.error ?? "Upload failed.");
        added += d.added ?? 0;
        unconverted.push(...(d.unconverted ?? []));
        for (const fam of d.families ?? []) names.add(fam.name);
        setFamilies((cur) => {
          const next = [...cur];
          for (const fam of d.families ?? []) {
            const at = next.findIndex((x) => x.id === fam.id);
            if (at >= 0) next[at] = fam;
            else next.push(fam);
          }
          return next.sort((a, b) => a.name.localeCompare(b.name));
        });
        const skipped = d.skipped ?? [];
        list[i] = { ...list[i]!, state: "done", note: skipped.length ? `${skipped.length} skipped: ${skipped.map((s) => `${s.name} (${s.reason})`).join("; ")}` : d.added && d.added > 1 ? `${d.added} styles` : undefined };
      } catch (e) {
        list[i] = { ...list[i]!, state: "error", note: e instanceof Error ? e.message : "Upload failed." };
      }
      setProgress([...list]);
    }
    setBusy(false);
    const failed = list.filter((p) => p.state === "error").length;
    setSummary(
      added
        ? { text: `Added ${added} style${added === 1 ? "" : "s"} to ${[...names].join(", ")}.${unconverted.length ? ` ${unconverted.length} file${unconverted.length === 1 ? " was" : "s were"} kept in the uploaded format (WOFF2 conversion wasn't possible).` : ""}${failed ? ` ${failed} file${failed === 1 ? "" : "s"} couldn't be added.` : ""}` }
        : { text: "No fonts were added. See the list for why.", error: true },
    );
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <style>{css}</style>
      {canManage && (
        <section className="card p-5" aria-labelledby="font-upload">
          <h2 id="font-upload" className="text-[15px] font-bold">
            Add a font family
          </h2>
          <p className="mt-1 text-[13.5px] text-ink-2">
            Upload every style at once: a .zip from your font vendor, or several TTF, OTF, WOFF or WOFF2 files. Carmia reads each file’s family, weight and style, and converts it to WOFF2 so courses load fast. Variable fonts work too.
          </p>
          <label className="mt-4 flex items-start gap-2.5 text-[13.5px]">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-accent)]" checked={license} onChange={(e) => setLicense(e.target.checked)} />
            <span>My organization’s license allows embedding these fonts in courses and course exports.</span>
          </label>
          <div
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              if (!busy) void upload([...e.dataTransfer.files]);
            }}
            className={`mt-4 grid place-items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${drag ? "border-accent bg-accent/5" : "border-line"}`}
          >
            <FileArchive size={26} className="text-ink-3" aria-hidden />
            <p className="text-[14px] font-semibold">Drop font files or a .zip here</p>
            <p className="text-[12.5px] text-ink-3">Up to 10 MB a file, 40 MB a zip</p>
            <button type="button" className="btn-primary mt-1 h-9" disabled={busy} onClick={() => (license ? input.current?.click() : setSummary({ text: "First confirm that your license allows embedding these fonts in courses.", error: true }))}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Choose files
            </button>
            <input ref={input} type="file" hidden multiple accept={ACCEPT} aria-label="Font files" onChange={(e) => (void upload([...(e.target.files ?? [])]), (e.target.value = ""))} />
          </div>
          {progress.length > 0 && (
            <ul className="mt-4 max-h-64 space-y-1 overflow-y-auto text-[13px]" aria-label="Upload progress">
              {progress.map((p, i) => (
                <li key={`${p.name}${i}`} className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0">
                    {p.state === "working" ? <Loader2 size={14} className="animate-spin text-ink-3" /> : p.state === "done" ? <Check size={14} className="text-emerald-700" /> : p.state === "error" ? <AlertTriangle size={14} className="text-red-700" /> : <span className="block size-3.5 rounded-full border border-line" />}
                  </span>
                  <span className="min-w-0">
                    <span className="font-medium">{p.name}</span>
                    {p.state === "working" && <span className="text-ink-3"> · reading and converting…</span>}
                    {p.note && <span className={p.state === "error" ? " text-red-700" : " text-ink-3"}> · {p.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {summary && (
            <p role={summary.error ? "alert" : "status"} className={`mt-3 rounded-lg px-3 py-2 text-[13px] ${summary.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"}`}>
              {summary.text}
            </p>
          )}
        </section>
      )}

      {families.length === 0 ? (
        <div className="card grid place-items-center gap-2 px-6 py-14 text-center">
          <p className="text-[15px] font-semibold">No fonts in the library yet</p>
          <p className="max-w-md text-sm text-ink-2">Fonts you add here can be used in any brand kit or course: pick them in Theme mode’s Fonts section or in a brand kit.</p>
        </div>
      ) : (
        <ul className="space-y-4" aria-label="Font families">
          {families.map((f) => (
            <FamilyCard key={f.id} family={f} canManage={canManage} onChange={(next) => setFamilies((cur) => (next ? cur.map((x) => (x.id === f.id ? next : x)) : cur.filter((x) => x.id !== f.id)))} />
          ))}
        </ul>
      )}
    </div>
  );
}

function FamilyCard({ family, canManage, onChange }: { family: LibraryFamily; canManage: boolean; onChange: (f: LibraryFamily | null) => void }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(family.name);
  const [error, setError] = useState("");
  const [sample, setSample] = useState("The quick brown fox jumps over the lazy dog");
  const fallback = family.fallback === "serif" ? "serif" : family.fallback === "mono" ? "monospace" : "sans-serif";
  const total = family.faces.reduce((n, f) => n + f.bytes, 0);

  const rename = async () => {
    setError("");
    const r = await renameFamilyAction(family.id, name);
    if (!r.ok) return setError(r.error);
    setRenaming(false);
    onChange({ ...family, name: name.trim() });
  };

  return (
    <li className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
        {renaming ? (
          <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={(e) => (e.preventDefault(), void rename())}>
            <input autoFocus aria-label="Family name" className="field h-9 max-w-sm" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (setRenaming(false), setName(family.name))} />
            <button className="btn-primary h-9">Save</button>
            <button type="button" className="btn-ghost h-9" onClick={() => (setRenaming(false), setName(family.name))}>
              Cancel
            </button>
          </form>
        ) : (
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[19px] font-semibold" style={{ fontFamily: `"${family.name}", ${fallback}` }}>
              {family.name}
            </h2>
            <p className="text-[12.5px] text-ink-3">
              {family.faces.length} style{family.faces.length === 1 ? "" : "s"} · {kb(total)}
              {family.faces.some((x) => x.variable) && " · variable"}
            </p>
          </div>
        )}
        {canManage && !renaming && (
          <div className="flex flex-wrap items-center gap-1">
            <label className="sr-only" htmlFor={`fb-${family.id}`}>
              Fallback for {family.name}
            </label>
            <select
              id={`fb-${family.id}`}
              className="field h-8 w-auto py-0 text-[13px]"
              value={family.fallback}
              title="Shown while the font loads, and on devices that block web fonts"
              onChange={async (e) => {
                const v = e.target.value as LibraryFamily["fallback"];
                const r = await setFamilyFallbackAction(family.id, v);
                if (r.ok) onChange({ ...family, fallback: v });
                else setError(r.error);
              }}
            >
              <option value="sans">Sans serif fallback</option>
              <option value="serif">Serif fallback</option>
              <option value="mono">Monospace fallback</option>
            </select>
            <button type="button" className="btn-ghost h-8 px-2 text-[13px]" onClick={() => setRenaming(true)}>
              <Pencil size={14} /> Rename
            </button>
            <button
              type="button"
              className="btn-ghost h-8 px-2 text-[13px] text-red-700 hover:bg-red-50"
              onClick={async () => {
                if (!confirm(`Delete ${family.name} from the font library? Courses and brand kits that use it keep working.`)) return;
                const r = await deleteFamilyAction(family.id);
                if (r.ok) onChange(null);
                else setError(r.error);
              }}
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mx-5 mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800">
          {error}
        </p>
      )}
      <div className="px-5 pt-3">
        <label className="sr-only" htmlFor={`sample-${family.id}`}>
          Sample text for {family.name}
        </label>
        <input id={`sample-${family.id}`} className="h-8 w-full rounded-md border border-transparent px-2 text-[13px] text-ink-3 hover:border-control focus:border-accent focus:outline-none" value={sample} onChange={(e) => setSample(e.target.value.slice(0, 120))} />
      </div>
      <ul className="divide-y divide-line px-5 pb-2" aria-label={`${family.name} styles`}>
        {family.faces.map((x) => {
          const [lo, hi] = x.weight.split(" ").map(Number);
          const weights = hi && hi !== lo ? [lo!, Math.round((lo! + hi) / 2 / 100) * 100, hi] : [lo ?? 400];
          return (
            <li key={`${x.weight}${x.style}`} className="flex items-center gap-x-4 gap-y-1 py-2.5 max-sm:flex-wrap">
              <div className="w-40 shrink-0 max-sm:order-1 max-sm:w-auto max-sm:flex-1">
                <p className="text-[13px] font-semibold">{faceLabel(x)}</p>
                <p className="text-[11.5px] text-ink-3">
                  {x.weight} {x.style === "italic" ? "italic" : ""} · {x.format.toUpperCase()} · {kb(x.bytes)}
                </p>
              </div>
              <div className="min-w-0 flex-1 space-y-0.5 max-sm:order-3 max-sm:basis-full">
                {weights.map((w) => (
                  <p key={w} className="truncate text-[22px] leading-snug max-sm:text-[18px]" style={{ fontFamily: `"${family.name}", ${fallback}`, fontWeight: w, fontStyle: x.style }}>
                    {sample || family.name}
                  </p>
                ))}
              </div>
              {canManage && family.faces.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove ${faceLabel(x)}`}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-red-50 hover:text-red-700 max-sm:order-2"
                  onClick={async () => {
                    const r = await deleteFamilyAction(family.id, { weight: x.weight, style: x.style });
                    if (r.ok) onChange({ ...family, faces: family.faces.filter((y) => y !== x) });
                    else setError(r.error);
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}
