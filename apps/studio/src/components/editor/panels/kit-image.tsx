"use client";

/** The kit's image picker: drop, paste, upload, free photos or the library, focus point, alt text, credit. */
import { FolderOpen, ImageUp, Images, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { keepOriginalImages, setKeepOriginalImages, uploadImage } from "@/lib/upload";
import { LibraryPicker } from "../LibraryPicker";
import type { Path } from "../SchemaForm";
import { StockPicker } from "../StockPicker";
import { Field, inputCls, More, Switch, TextInput, usePanel, valueAt } from "./kit-base";

interface MediaValue {
  src?: string;
  alt?: string;
  decorative?: boolean;
  focal?: { x: number; y: number };
  credit?: string;
  width?: number;
  height?: number;
}

/**
 * An image: drop, paste, upload, free photos or the library; the picture itself sets the focus point;
 * then alt text (or decorative). File paths never show.
 */
export function ImagePicker({ label = "Image", path, optional = false, aspect = "16 / 9", hint, decorativeOnly = false }: { label?: string; path: Path; optional?: boolean; aspect?: string; hint?: ReactNode; decorativeOnly?: boolean }) {
  const { block, ops } = usePanel();
  const v = (valueAt(block, path) ?? {}) as MediaValue;
  const focal = v.focal ?? { x: 0.5, y: 0.5 };
  const [picker, setPicker] = useState<null | "stock" | "library">(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [keep, setKeep] = useState(false);
  useEffect(() => setKeep(keepOriginalImages()), []);
  const file = useRef<HTMLInputElement>(null);
  const altId = useId();
  const put = (m: MediaValue) => ops.set(path, { ...v, ...m, alt: m.alt || v.alt || "", decorative: decorativeOnly || (m.decorative ?? v.decorative ?? false), focal: { x: 0.5, y: 0.5 }, credit: m.credit });
  const upload = async (f?: File | null) => {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      put(await uploadImage(f, keep));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  const sources = (
    <>
      <button type="button" className="btn-ghost h-8 justify-start gap-2 px-2.5 text-[13px]" onClick={() => (setMenu(false), file.current?.click())}>
        <ImageUp size={15} /> Upload
      </button>
      <button type="button" className="btn-ghost h-8 justify-start gap-2 px-2.5 text-[13px]" onClick={() => (setMenu(false), setPicker("stock"))}>
        <Images size={15} /> Free photos
      </button>
      <button type="button" className="btn-ghost h-8 justify-start gap-2 px-2.5 text-[13px]" onClick={() => (setMenu(false), setPicker("library"))}>
        <FolderOpen size={15} /> Your library
      </button>
    </>
  );
  return (
    <Field label={label} hint={hint}>
      <div
        className={`rounded-xl transition ${over ? "ring-2 ring-accent" : ""}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), upload(e.dataTransfer.files[0]))}
        onPaste={(e) => {
          const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
          if (f) (e.preventDefault(), upload(f));
        }}
      >
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" aria-label={`Upload ${label.toLowerCase()}`} onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
        {v.src ? (
          <div className="group relative overflow-hidden rounded-xl bg-canvas ring-1 ring-line" style={{ aspectRatio: aspect }}>
            <button
              type="button"
              className="absolute inset-0 cursor-crosshair"
              aria-label="Set the focus point: the part kept in view when the picture is cropped"
              title="Click the part of the picture that must stay in view"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                ops.set([...path, "focal"], { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) });
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.src} alt="" className="h-full w-full object-cover" style={{ objectPosition: `${focal.x * 100}% ${focal.y * 100}%` }} />
              <span className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-white/20 shadow-[0_0_0_1px_rgb(0_0_0/0.35),0_2px_6px_rgb(0_0_0/0.3)]" style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }} />
            </button>
            <div className="absolute top-2 right-2 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
              <div className="relative" onKeyDown={(e) => e.key === "Escape" && menu && (e.stopPropagation(), setMenu(false))}>
                <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md bg-white/95 px-2 text-[12px] font-semibold text-ink shadow-sm ring-1 ring-black/10 hover:bg-white" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Replace
                </button>
                {menu && (
                  <>
                    <div className="fixed inset-0 z-10" aria-hidden onClick={() => setMenu(false)} />
                    <div role="menu" className="absolute top-8 right-0 z-20 grid w-44 rounded-lg border border-line bg-white p-1 shadow-lg">
                      {sources}
                    </div>
                  </>
                )}
              </div>
              {optional && (
                <button type="button" className="grid size-7 place-items-center rounded-md bg-white/95 text-ink shadow-sm ring-1 ring-black/10 hover:bg-white hover:text-red-700" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => ops.set(path, undefined)}>
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        ) : optional ? (
          <div className="relative" onKeyDown={(e) => e.key === "Escape" && menu && (e.stopPropagation(), setMenu(false))}>
            <button type="button" className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line text-[13px] font-semibold text-ink-2 transition hover:border-accent hover:text-accent" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ImageUp size={15} />} Add a picture
            </button>
            {menu && (
              <>
                <div className="fixed inset-0 z-10" aria-hidden onClick={() => setMenu(false)} />
                <div role="menu" className="absolute top-11 left-1/2 z-20 grid w-44 -translate-x-1/2 rounded-lg border border-line bg-white p-1 shadow-lg">
                  {sources}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="grid place-items-center gap-2.5 rounded-xl border border-dashed border-line bg-canvas/60 px-3 py-5 text-center" style={{ aspectRatio: aspect }}>
            {busy ? (
              <Loader2 size={20} className="animate-spin text-ink-3" />
            ) : (
              <>
                <p className="text-[12.5px] text-ink-3">Drop or paste a picture, or</p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  <button type="button" className="btn-primary h-8 px-2.5 text-[12.5px]" onClick={() => file.current?.click()}>
                    <ImageUp size={14} /> Upload
                  </button>
                  <button type="button" className="btn-ghost h-8 border border-line bg-white px-2 text-[12.5px]" onClick={() => setPicker("stock")} title="Free photos">
                    <Images size={14} /> Photos
                  </button>
                  <button type="button" className="btn-ghost h-8 border border-line bg-white px-2 text-[12.5px]" onClick={() => setPicker("library")} title="Your image library">
                    <FolderOpen size={14} /> Library
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-red-700">
          {error}
        </p>
      )}
      {v.src && !decorativeOnly && (
        <div className="space-y-2 pt-1">
          {!v.decorative && (
            <div className="space-y-1">
              <label htmlFor={altId} className="text-[12px] font-semibold text-ink-2">
                Alt text
              </label>
              <textarea
                id={altId}
                rows={2}
                className={`${inputCls} h-auto resize-none py-2 leading-snug ${!v.alt?.trim() ? "border-amber-400" : ""}`}
                placeholder="What the picture shows, for people who can't see it"
                value={v.alt ?? ""}
                onChange={(e) => ops.set([...path, "alt"], e.target.value)}
              />
            </div>
          )}
          <Switch label="Decorative only" hint="Screen readers skip it: for pictures that add nothing to the words." on={!!v.decorative} onChange={(d) => ops.set([...path, "decorative"], d)} />
          <More label="Credit and file">
            <TextInput label="Credit" value={v.credit} placeholder="Photo: Name / Source" onChange={(c) => ops.set([...path, "credit"], c)} />
            <label className="flex items-center gap-2 text-[12.5px] text-ink-2" title="Uploads are normally resized to 2400 px and saved as WebP. Keep the original for pixel-exact screenshots and diagrams.">
              <input type="checkbox" className="accent-[var(--color-accent)]" checked={keep} onChange={(e) => (setKeep(e.target.checked), setKeepOriginalImages(e.target.checked))} />
              Upload at full quality (no resizing)
            </label>
          </More>
        </div>
      )}
      <AnimatePresence>
        {picker === "library" && <LibraryPicker onClose={() => setPicker(null)} onPick={(m) => (setPicker(null), put({ src: m.src, width: m.width || undefined, height: m.height || undefined, alt: m.alt }))} />}
        {picker === "stock" && <StockPicker initialQuery={v.alt ?? ""} onClose={() => setPicker(null)} onPick={(m) => (setPicker(null), put(m))} />}
      </AnimatePresence>
    </Field>
  );
}
