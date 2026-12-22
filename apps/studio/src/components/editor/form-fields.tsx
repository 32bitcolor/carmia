"use client";

/** The schema form's field widgets that do more than one input: labeled field, image, file uploads, color and code. */
import { ImageUp, Images, FolderOpen, Loader2, Pipette } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { keepOriginalImages, setKeepOriginalImages, uploadFile, uploadImage, uploadStoryline } from "@/lib/upload";
import { LibraryPicker } from "./LibraryPicker";
import { StockPicker } from "./StockPicker";
import type { FormOps, Path } from "./SchemaForm";
import { SwatchRow } from "./swatches";

/** A field's label above its control, with optional help text below. */
export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      {children}
      {help && <p className="text-[11.5px] leading-snug text-ink-3">{help}</p>}
    </div>
  );
}

export const input = "h-8 w-full rounded-md border border-control bg-white px-2.5 text-[13px] outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15";

/** An image: upload, stock search, URL, focal point, alt text. `bare` is for decorative backgrounds (no alt text or credit, and a Remove button). */
export function MediaField({ value, path, ops, bare = false }: { value?: Record<string, unknown>; path: Path; ops: FormOps; bare?: boolean }) {
  const v = (value ?? {}) as { src?: string; alt?: string; decorative?: boolean; focal?: { x: number; y: number }; credit?: string };
  const focal = v.focal ?? { x: 0.5, y: 0.5 };
  const [stock, setStock] = useState(false);
  const [library, setLibrary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [keep, setKeep] = useState(false);
  useEffect(() => setKeep(keepOriginalImages()), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const media = await uploadImage(file, keep);
      // New image: keep the alt text if any, reset the focal point.
      ops.set(path, { ...v, ...media, alt: v.alt ?? "", ...(bare && { decorative: true }), focal: { x: 0.5, y: 0.5 } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={`space-y-2 rounded-lg border p-2.5 transition ${over ? "border-accent bg-accent/[0.04]" : "border-line"}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files[0]);
      }}
      onPaste={(e) => {
        const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
        if (f) (e.preventDefault(), upload(f));
      }}
    >
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} aria-label="Upload image file" />
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" title="Upload, or drop / paste an image here" className="btn-ghost h-8 border border-dashed border-line px-2 text-[12.5px]" disabled={busy} onClick={() => fileInput.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />} {busy ? "Uploading…" : "Upload"}
        </button>
        <button type="button" title="Search royalty-free images" className="btn-ghost h-8 border border-dashed border-line px-2 text-[12.5px]" onClick={() => setStock(true)}>
          <Images size={14} /> Free images
        </button>
        <button type="button" title="Choose from your image library: uploads, imports and screenshots" className="btn-ghost h-8 border border-dashed border-line px-2 text-[12.5px]" onClick={() => setLibrary(true)}>
          <FolderOpen size={14} /> Library
        </button>
      </div>
      <label className="flex items-center gap-1.5 text-[11.5px] text-ink-3" title="Optimized uploads are resized to 2400 px at most, metadata stripped, and saved as WebP. Keep the original for pixel-exact screenshots and diagrams.">
        <input type="checkbox" checked={keep} onChange={(e) => (setKeep(e.target.checked), setKeepOriginalImages(e.target.checked))} /> Keep the original file (don’t optimize)
      </label>
      <AnimatePresence>
        {library && (
          <LibraryPicker
            onClose={() => setLibrary(false)}
            onPick={(m) => {
              setLibrary(false);
              // The library's alt text when it has one, else what the block had.
              ops.set(path, { ...v, src: m.src, width: m.width || undefined, height: m.height || undefined, alt: m.alt || v.alt || "", credit: undefined, decorative: bare || v.decorative, focal: { x: 0.5, y: 0.5 } });
            }}
          />
        )}
        {stock && (
          <StockPicker
            initialQuery={v.alt ?? ""}
            onClose={() => setStock(false)}
            onPick={(m) => {
              setStock(false);
              ops.set(path, { ...v, ...m, alt: m.alt || v.alt || "", decorative: bare, focal: { x: 0.5, y: 0.5 } });
            }}
          />
        )}
      </AnimatePresence>
      {error && (
        <p role="alert" className="text-[12px] text-red-600">
          {error}
        </p>
      )}
      {v.src ? (
        <button
          type="button"
          title="Click to set the focal point (kept in view when cropped)"
          className="relative block aspect-video w-full overflow-hidden rounded-md bg-canvas"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            ops.set([...path, "focal"], { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) });
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={v.src} alt="" className="h-full w-full object-cover" style={{ objectPosition: `${focal.x * 100}% ${focal.y * 100}%` }} />
          <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]" style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }} />
        </button>
      ) : null}
      <input className={input} placeholder="Image URL" value={v.src ?? ""} onChange={(e) => (e.target.value ? (v.src ? ops.set([...path, "src"], e.target.value) : ops.set(path, { src: e.target.value, alt: "", decorative: bare, focal: { x: 0.5, y: 0.5 } })) : undefined)} aria-label="Image URL" />
      {bare ? (
        v.src && (
          <button type="button" className="text-[12px] text-ink-3 hover:text-ink" onClick={() => ops.set(path, undefined)}>
            Remove image
          </button>
        )
      ) : (
        <>
      <input className={input} placeholder="Alt text: describe the image" value={v.alt ?? ""} disabled={v.decorative} onChange={(e) => ops.set([...path, "alt"], e.target.value)} aria-label="Alt text" />
      <input className={input} placeholder="Credit (e.g. Photo: Name / Source)" value={v.credit ?? ""} onChange={(e) => ops.set([...path, "credit"], e.target.value || undefined)} aria-label="Image credit" />
      <label className="flex items-center gap-2 text-[12px] text-ink-2">
        <input type="checkbox" checked={!!v.decorative} onChange={(e) => ops.set([...path, "decorative"], e.target.checked)} /> Decorative (hidden from screen readers)
      </label>
        </>
      )}
    </div>
  );
}

/** An upload from a hidden file input: busy and error state, the input's ref and its change handler (runs `run` on the picked file). */
function useFileUpload(run: (file: File) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      await run(f);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, ref, onChange };
}

/** The button that opens a hidden file input ("Uploading…" with a spinner while busy). */
function UploadButton({ busy, idle, onClick }: { busy: boolean; idle: string; onClick: () => void }) {
  return (
    <button type="button" className="btn-ghost h-8 shrink-0 border border-line px-2 text-[12.5px]" disabled={busy} onClick={onClick}>
      {busy ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />} {busy ? "Uploading…" : idle}
    </button>
  );
}

const UploadError = ({ error }: { error: string | null }) => (error ? <p role="alert" className="text-[12px] text-red-600">{error}</p> : null);

export const AUDIO_FILE = { label: "Audio file", accept: ".mp3,.m4a,.aac,.ogg,.oga,.wav,.weba,audio/*", placeholder: "Upload an MP3, M4A, OGG or WAV" };

/** A URL field with an upload button (audio, video and caption files). */
export function FileUrlField({ value, path, ops, accept, placeholder, label }: { value?: string; path: Path; ops: FormOps; accept: string; placeholder: string; label: string }) {
  const up = useFileUpload(async (f) => ops.set(path, (await uploadFile(f)).src));
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <input aria-label={label} className={input} placeholder={placeholder} value={value ?? ""} onChange={(e) => ops.set(path, e.target.value)} />
        <input ref={up.ref} type="file" accept={accept} className="hidden" aria-label={`Upload ${label.toLowerCase()}`} onChange={up.onChange} />
        <UploadButton busy={up.busy} idle="Upload" onClick={() => up.ref.current?.click()} />
      </div>
      <UploadError error={up.error} />
    </div>
  );
}

/** A whole uploaded file shown by name (Replace once there is one): the file block's document, a Storyline package. */
function PackageField({ label, help, empty, inputLabel, accept, value, upload }: { label: string; help: string; empty: string; inputLabel: string; accept: string; value?: Record<string, unknown>; upload: (file: File) => Promise<void> }) {
  const up = useFileUpload(upload);
  const name = (value?.name as string) || "";
  return (
    <Field label={label} help={help}>
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate rounded-md border border-line bg-white px-2.5 py-1.5 text-[13px] text-ink-2">{name || empty}</span>
        <input ref={up.ref} type="file" className="hidden" aria-label={inputLabel} accept={accept} onChange={up.onChange} />
        <UploadButton busy={up.busy} idle={name ? "Replace" : "Upload"} onClick={() => up.ref.current?.click()} />
      </div>
      <UploadError error={up.error} />
    </Field>
  );
}

export function DocumentField({ value, path, ops }: { value?: Record<string, unknown>; path: Path; ops: FormOps }) {
  return (
    <PackageField
      label="File"
      help="PDF, Word, Excel, PowerPoint, CSV, text or ZIP (up to 60 MB)"
      empty="No file yet"
      inputLabel="Upload file"
      accept=".pdf,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.odt,.ods,.odp,.csv,.txt,.md,.zip,.rtf"
      value={value}
      upload={async (f) => {
        const r = (await uploadFile(f)) as { src: string; name?: string; size?: number; type?: string };
        ops.set(path, { src: r.src, name: r.name ?? f.name, size: r.size ?? f.size, type: r.type });
      }}
    />
  );
}

export function StorylineField({ value, path, ops }: { value?: Record<string, unknown>; path: Path; ops: FormOps }) {
  return (
    <PackageField
      label="Storyline package"
      help="Publish from Storyline for Web (or LMS), zip the output folder and upload it here (up to 95 MB). It runs inside the lesson, sandboxed."
      empty="No package yet"
      inputLabel="Upload Storyline zip"
      accept=".zip,application/zip"
      value={value}
      upload={async (f) => {
        const r = await uploadStoryline(f);
        ops.set(path, { src: r.src, name: r.name, size: r.size });
      }}
    />
  );
}

export function CodeField({ label, help, value, path, ops, rows }: { label: string; help?: string; value?: string; path: Path; ops: FormOps; rows: number }) {
  return (
    <Field label={label} help={help}>
      <textarea aria-label={label} spellCheck={false} rows={rows} className="w-full resize-y rounded-md border border-control bg-[#fbfbfc] px-2.5 py-2 font-mono text-[12.5px] leading-relaxed outline-none focus:border-accent focus:ring-2 focus:ring-accent/15" value={value ?? ""} onChange={(e) => ops.set(path, e.target.value)} />
    </Field>
  );
}

/** A #rrggbb color: swatch picker plus a typed value; clearing it falls back to the theme. */
export function ColorField({ label, help, value, path, ops, placeholder = "Theme color" }: { label: string; help?: string; value?: string; path: Path; ops: FormOps; placeholder?: string }) {
  // An item in a color list is removed with the list's delete button, so it can't be cleared to nothing.
  const inList = typeof path[path.length - 1] === "number";
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);
  // The EyeDropper API (Chromium): checked after mount so server and client markup match.
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick("EyeDropper" in window), []);
  return (
    <Field label={label} help={help}>
      <div className="flex items-center gap-2">
        <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md border border-line" style={{ background: value ?? "repeating-conic-gradient(#e5e7eb 0 25%, #fff 0 50%) 0 0 / 10px 10px" }}>
          <input type="color" aria-label={`${label} picker`} className="absolute inset-0 cursor-pointer opacity-0" value={value ?? "#888888"} onChange={(e) => ops.set(path, e.target.value)} />
        </span>
        {canPick && (
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-md border border-line text-ink-3 hover:bg-black/5"
            aria-label={`Pick ${label.toLowerCase()} from the screen`}
            title="Eyedropper"
            onClick={async () => {
              try {
                const r = await new (globalThis as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open();
                if (/^#[0-9a-f]{6}$/i.test(r.sRGBHex)) ops.set(path, r.sRGBHex.toLowerCase());
              } catch {
                /* canceled */
              }
            }}
          >
            <Pipette size={14} />
          </button>
        )}
        <input
          aria-label={label}
          className={input}
          placeholder={placeholder}
          value={draft}
          onChange={(e) => {
            const v = e.target.value.trim();
            setDraft(v);
            if (v === "") {
              if (!inList) ops.set(path, undefined);
            } else if (/^#[0-9a-fA-F]{6}$/.test(v)) ops.set(path, v.toLowerCase());
          }}
        />
        {value && !inList && (
          <button type="button" className="shrink-0 text-[12px] text-ink-3 hover:text-ink" onClick={() => ops.set(path, undefined)}>
            Clear
          </button>
        )}
      </div>
      <SwatchRow value={value} label={label} onPick={(hex) => ops.set(path, hex)} />
    </Field>
  );
}
