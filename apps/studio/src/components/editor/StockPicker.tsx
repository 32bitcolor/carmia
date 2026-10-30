"use client";

import { Loader2, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

interface StockImage {
  id: string;
  title: string;
  thumb: string;
  width: number | null;
  height: number | null;
  creator: string | null;
  license: string;
  provider: string;
}
export interface StockMedia {
  src: string;
  width: number;
  height: number;
  alt: string;
  credit: string;
}

const SUGGESTIONS = ["teamwork", "office meeting", "laptop", "mountains", "city", "handshake", "classroom", "abstract"];

/**
 * Royalty-free image search (Openverse). Results are limited to licences that
 * allow commercial use and modification; picking one imports it into this
 * server's assets with the credit and licence filled in.
 */
export function StockPicker({ initialQuery = "", onPick, onClose }: { initialQuery?: string; onPick: (m: StockMedia) => void; onClose: () => void }) {
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState<StockImage[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<"auto" | "openverse" | "commons">("auto");
  const [used, setUsed] = useState<{ source: string; fellBack: boolean } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !importing && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, importing]);

  const run = async (query: string, p: number) => {
    const my = ++seq.current;
    if (!query.trim()) return (setResults([]), setHasMore(false));
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/stock/search?q=${encodeURIComponent(query)}&page=${p}&source=${source}`);
      const d = await r.json();
      if (my !== seq.current) return;
      if (!r.ok) throw new Error(d.error);
      setResults((prev) => (p === 1 ? d.results : [...prev, ...d.results]));
      setHasMore(d.hasMore);
      setPage(p);
      setUsed({ source: d.source, fellBack: d.fellBack });
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : "Search failed.");
    } finally {
      if (my === seq.current) setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => run(q, 1), 350);
    return () => clearTimeout(t);
  }, [q, source]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (img: StockImage) => {
    setImporting(img.id);
    setError(null);
    try {
      const r = await fetch("/api/stock/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: img.id }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      onPick(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
      setImporting(null);
    }
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && !importing && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Search free images"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="flex h-[min(760px,90vh)] w-[min(1040px,100%)] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <Search size={18} className="text-ink-3" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search millions of free images…" aria-label="Search images" className="h-9 flex-1 bg-transparent text-[15px] outline-none" />
          {loading && <Loader2 size={16} className="animate-spin text-ink-3" />}
          <select aria-label="Image source" value={source} onChange={(e) => setSource(e.target.value as typeof source)} className="h-8 rounded-md border border-line bg-white px-2 text-[13px] text-ink-2">
            <option value="auto">All open libraries</option>
            <option value="openverse">Openverse</option>
            <option value="commons">Wikimedia Commons</option>
          </select>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose} disabled={!!importing}>
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {!q.trim() ? (
            <div className="grid h-full place-items-center text-center">
              <div>
                <p className="text-sm font-semibold">Find a royalty-free image</p>
                <p className="mt-1 text-sm text-ink-3">Every result allows commercial use and editing. Credit is added for you.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} className="rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-2 hover:border-accent hover:text-accent" onClick={() => setQ(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : results.length === 0 && !loading ? (
            <p className="py-16 text-center text-sm text-ink-3">No images found for “{q}”. Try a broader word.</p>
          ) : (
            <>
              <ul className="columns-2 gap-3 sm:columns-3 lg:columns-4">
                {results.map((img) => (
                  <li key={img.id} className="mb-3 break-inside-avoid">
                    <button
                      type="button"
                      disabled={!!importing}
                      onClick={() => pick(img)}
                      className="group relative block w-full overflow-hidden rounded-lg bg-canvas text-left focus-visible:ring-2 focus-visible:ring-accent"
                      style={{ aspectRatio: img.width && img.height ? `${img.width} / ${img.height}` : "4 / 3" }}
                      aria-label={`${img.title}${img.creator ? ` by ${img.creator}` : ""}, ${img.license}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.thumb} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
                      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2.5 pt-8 text-[11.5px] leading-tight text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                        <span className="block truncate font-semibold">{img.title}</span>
                        <span className="block truncate text-white/80">
                          {img.creator ? `${img.creator} · ` : ""}
                          {img.license}
                        </span>
                      </span>
                      <AnimatePresence>
                        {importing === img.id && (
                          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-semibold text-ink">
                            <span className="flex items-center gap-2">
                              <Loader2 size={16} className="animate-spin" /> Adding…
                            </span>
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </button>
                  </li>
                ))}
              </ul>
              {hasMore && (
                <div className="py-3 text-center">
                  <button className="btn-ghost border border-line" disabled={loading} onClick={() => run(q, page + 1)}>
                    {loading ? "Loading…" : "Load more"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <p className="border-t border-line px-5 py-2.5 text-[12px] text-ink-3">
          {used?.fellBack && <span className="mr-1 font-semibold text-amber-700">Openverse is unavailable, so these results are from Wikimedia Commons.</span>}
          Images from{" "}
          <a href="https://openverse.org" target="_blank" rel="noopener" className="underline">
            Openverse
          </a>{" "}
          and{" "}
          <a href="https://commons.wikimedia.org" target="_blank" rel="noopener" className="underline">
            Wikimedia Commons
          </a>
          , limited to licences that allow commercial use and modification (CC0, public domain, CC BY, CC BY-SA). Credit is added automatically.
        </p>
      </motion.div>
    </motion.div>
  );
}
