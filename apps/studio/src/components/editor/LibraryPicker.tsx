"use client";

import { Folder, Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { pickLibraryImagesAction } from "@/app/image-actions";
import type { FolderView, LibraryItem } from "@/lib/image-library-types";
import { folderOptions } from "../images/ItemDetails";
import { Modal } from "../library/Modal";

export interface LibraryMedia {
  src: string;
  width: number;
  height: number;
  alt: string;
}

/** Choose an image from Carmia's image library (uploads, imports and screenshots), with its saved alt text. */
export function LibraryPicker({ onPick, onClose }: { onPick: (m: LibraryMedia) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("all");
  const [label, setLabel] = useState("");
  const [type, setType] = useState("all");
  const [data, setData] = useState<{ items: LibraryItem[]; total: number; folders: FolderView[]; labels: { label: string; count: number }[] } | null>(null);
  const [limit, setLimit] = useState(60);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await pickLibraryImagesAction({ q, folder, label, type, limit });
      setLoading(false);
      if (!r.ok) return setError(r.error);
      setData(r.data!);
    }, 200);
    return () => clearTimeout(t);
  }, [q, folder, label, type, limit]);
  const sel = "field h-9 w-auto! max-w-full pr-8 text-[13px]";
  return (
    <Modal title="Choose from the image library" onClose={onClose} width={900}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-52 flex-1">
            <span className="sr-only">Search the library</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
            <input className="field h-9 pl-9 text-[13.5px]" type="search" placeholder="Search names, alt text, labels…" value={q} onChange={(e) => (setQ(e.target.value), setLimit(60))} autoFocus />
          </label>
          <select aria-label="Folder" className={sel} value={folder} onChange={(e) => (setFolder(e.target.value), setLimit(60))}>
            <option value="all">All folders</option>
            <option value="unfiled">Not in a folder</option>
            {folderOptions(data?.folders ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {"  ".repeat(o.depth)}
                {o.label}
              </option>
            ))}
          </select>
          {(data?.labels.length ?? 0) > 0 && (
            <select aria-label="Label" className={sel} value={label} onChange={(e) => (setLabel(e.target.value), setLimit(60))}>
              <option value="">Any label</option>
              {data!.labels.map((l) => (
                <option key={l.label} value={l.label}>
                  {l.label} ({l.count})
                </option>
              ))}
            </select>
          )}
          <select aria-label="Type" className={sel} value={type} onChange={(e) => (setType(e.target.value), setLimit(60))}>
            <option value="all">All types</option>
            <option value="screenshots">Saved from captures</option>
            <option value="images">Uploads and imports</option>
          </select>
        </div>
        {error && (
          <p role="alert" className="text-[13px] text-red-700">
            {error}
          </p>
        )}
        <p className="text-[12.5px] text-ink-3" role="status">
          {loading ? <Loader2 size={13} className="inline animate-spin" /> : data ? `${data.total} image${data.total === 1 ? "" : "s"}` : ""}
        </p>
        {data && data.items.length === 0 && !loading && <p className="py-8 text-center text-[13.5px] text-ink-2">No images match. Upload images or take screenshots in Images.</p>}
        <ul className="grid max-h-[55vh] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4" aria-label="Library images">
          {data?.items.map((it) => (
            <li key={it.id}>
              <button type="button" className="card block w-full overflow-hidden text-left hover:ring-2 hover:ring-accent focus-visible:ring-2 focus-visible:ring-accent" onClick={() => onPick({ src: it.src, width: it.width, height: it.height, alt: it.alt })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.src} alt="" className={`aspect-[4/3] w-full bg-canvas ${it.kind === "screenshot" ? "object-cover object-top" : "object-contain"}`} loading="lazy" />
                <span className="block truncate px-2 pt-1.5 text-[12.5px] font-medium">{it.name}</span>
                <span className="flex items-center gap-1 truncate px-2 pb-1.5 text-[11.5px] text-ink-3">
                  {it.folderId && <Folder size={11} aria-hidden />}
                  {it.kind === "screenshot" ? it.capture?.collection : `${it.width} × ${it.height}`}
                  {it.stale && <span className="ml-auto rounded-full bg-amber-100 px-1.5 font-semibold text-amber-900">Stale</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {data && data.total > data.items.length && (
          <div className="text-center">
            <button type="button" className="btn-ghost h-8 border border-line px-3 text-[13px]" onClick={() => setLimit((l) => l + 60)}>
              Show more
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
