"use client";

import { Brush, CheckCircle2, ImageDown, Loader2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { readScroll } from "@carmia/capture";
import { Modal } from "../library/Modal";

interface Folder {
  id: string;
  label: string;
  depth: number;
}

/** What the person is looking at: which document, and where it's scrolled to. */
export interface Look {
  view?: { cf: string; x: number; y: number }[];
  version?: number;
  /** With the editor's unpublished changes. */
  draft?: boolean;
}

/**
 * "Save as image" on a captured screen: exactly what its viewport shows at that moment (scrolled where they left
 * it, with its edits), into the image library, where designers place it in courses like any other image.
 */
export function SaveAsImage({ captureId, version, ...rest }: { captureId: string; version: number; name: string; alt: string; folders: Folder[]; hasClick: boolean }) {
  const [look, setLook] = useState<Look | null>(null);
  const open = () => {
    const doc = document.querySelector<HTMLIFrameElement>(`iframe[data-capture="${CSS.escape(captureId)}"]`)?.contentDocument;
    setLook({ version, view: doc ? readScroll(doc) : undefined });
  };
  return (
    <>
      <button type="button" className="btn-ghost h-9 border border-line" onClick={open} title="Save what the screen shows now to the image library, for use in courses">
        <ImageDown className="size-4" aria-hidden="true" /> Save as image
      </button>
      <AnimatePresence>{look && <SaveAsImageDialog captureId={captureId} look={look} {...rest} onClose={() => setLook(null)} />}</AnimatePresence>
    </>
  );
}

export function SaveAsImageDialog({ captureId, look, name: initialName, alt: initialAlt, folders, hasClick, onClose }: { captureId: string; look: Look; name: string; alt: string; folders: Folder[]; hasClick: boolean; onClose: () => void }) {
  const [name, setName] = useState(initialName);
  const [alt, setAlt] = useState(initialAlt);
  const [folderId, setFolderId] = useState("");
  const [showClick, setShowClick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ key: string; src: string; width: number; height: number } | null>(null);
  const id = useId();
  // The picture itself, made the way the saved one will be.
  const [preview, setPreview] = useState<string | null>(null);
  const [noPreview, setNoPreview] = useState(false);
  useEffect(() => {
    let url = "";
    const stop = new AbortController();
    setPreview(null);
    setNoPreview(false);
    fetch(`/api/captures/${captureId}/image`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...look, showClick, preview: true }), signal: stop.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("no preview"))))
      .then((b) => setPreview((url = URL.createObjectURL(b))))
      .catch(() => !stop.signal.aborted && setNoPreview(true));
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [captureId, look, showClick]);

  const save = async () => {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/captures/${captureId}/image`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...look, name, alt, folderId: folderId || null, showClick }) }).catch(() => null);
    const body = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setError(body.error ?? "Couldn't save the image. Try again.");
    setSaved(body);
  };

  const libraryHref = saved ? `/images?${new URLSearchParams({ ...(folderId ? { folder: folderId } : {}), open: `i:${saved.key}` })}` : "/images";
  const footer = saved ? (
    <>
      <button type="button" className="btn-ghost h-9 border border-line" onClick={onClose}>
        Close
      </button>
      <Link href={libraryHref} className="btn-ghost h-9 border border-line">
        Open in image library
      </Link>
      <Link href={`/images/edit/${saved.key}`} className="btn-primary h-9">
        <Brush className="size-4" aria-hidden="true" /> Add arrows and callouts
      </Link>
    </>
  ) : (
    <>
      <button type="button" className="btn-ghost h-9 border border-line" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button type="button" className="btn-primary h-9" onClick={save} disabled={busy || !name.trim()}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImageDown className="size-4" aria-hidden="true" />} {busy ? "Saving…" : "Save image"}
      </button>
    </>
  );

  return (
    <Modal title="Save as image" width={640} onClose={onClose} busy={busy} footer={footer}>
      {saved ? (
        <div className="space-y-3" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CheckCircle2 className="size-4 text-accent" aria-hidden="true" /> Saved to the image library
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={saved.src} alt="" className="w-full rounded-lg border border-line" />
          <p className="text-[13px] text-ink-2">
            {saved.width} × {saved.height} px. Designers can now add it to courses from the image library (Image blocks, galleries and anywhere else images go).
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid min-h-40 place-items-center overflow-hidden rounded-lg border border-line bg-canvas" aria-live="polite">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Preview of the image" className="block w-full" />
            ) : (
              <span className="flex items-center gap-2 px-4 text-[13px] text-ink-3">
                {noPreview ? "No preview right now. You can still save the image." : <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Making a preview…</>}
              </span>
            )}
          </div>
          <p className="text-[13px] text-ink-2">Exactly what the screen shows now, saved at high resolution. To frame it differently, close this and scroll.{look.draft ? " Your unpublished changes are included." : ""}</p>
          <div>
            <label className="label" htmlFor={`${id}-name`}>
              Name
            </label>
            <input id={`${id}-name`} className="field" value={name} maxLength={180} onChange={(e) => setName(e.target.value)} disabled={busy} />
          </div>
          <div>
            <label className="label" htmlFor={`${id}-alt`}>
              Alt text
            </label>
            <input id={`${id}-alt`} className="field" value={alt} maxLength={500} onChange={(e) => setAlt(e.target.value)} disabled={busy} aria-describedby={`${id}-alt-help`} />
            <p id={`${id}-alt-help`} className="mt-1 text-[12px] text-ink-3">
              Used when the image is placed in a course; it can be changed there.
            </p>
          </div>
          <div>
            <label className="label" htmlFor={`${id}-folder`}>
              Folder
            </label>
            <select id={`${id}-folder`} className="field" value={folderId} onChange={(e) => setFolderId(e.target.value)} disabled={busy}>
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {"\u00a0\u00a0".repeat(f.depth)}
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          {hasClick && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" checked={showClick} onChange={(e) => setShowClick(e.target.checked)} disabled={busy} className="accent-[var(--color-accent)]" />
              Outline the element that was clicked next
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
