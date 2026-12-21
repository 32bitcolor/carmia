"use client";
import { shortDate, useHydrated } from "@/lib/use-hydrated";

import { MessagesSquare, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Thread, type ThreadComment } from "./Thread";

/**
 * Reviewing an uploaded file (video, PDF or image) beside the conversation. Used by reviewers
 * (/review/file/<token>) and by the team (/review/files/<id>); `api` is the comments base for either.
 *
 * Anchors: a video comment is made at the current time (focusing the box pauses the video); on a PDF or
 * an image, click where the comment is about to pin it (a PDF comment without a pin is on the page in view).
 */

type Kind = "video" | "pdf" | "image";
export interface FileVersion {
  number: number;
  src: string;
  name: string;
  createdAt: string;
}
interface Anchor {
  timecode?: number;
  page?: number;
  x?: number;
  y?: number;
}
type FileComment = ThreadComment & { timecode?: number | null; page?: number | null; x?: number | null; y?: number | null };

export const timeLabel = (s: number) => {
  const t = Math.floor(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
const anchorLabel = (a: Anchor | FileComment, pin?: number) =>
  [a.timecode != null ? `At ${timeLabel(a.timecode)}` : null, a.page != null ? `Page ${a.page}` : null, pin ? `Pin ${pin}` : a.x != null ? "Pinned" : null].filter(Boolean).join(" · ");

export function FileReviewRoom({ api, kind, versions, currentVersion, canComment, closedNote, canResolve, toolbar }: {
  api: string;
  kind: Kind;
  versions: FileVersion[];
  currentVersion: number;
  /** False for viewers, or reviewers when comments are off (closedNote says why). */
  canComment: boolean;
  closedNote?: string;
  canResolve: boolean;
  /** Extra controls at the right of the bar above the file (studio: link, settings, new version). */
  toolbar?: ReactNode;
}) {
  const hydrated = useHydrated();
  const [shown, setShown] = useState(currentVersion);
  useEffect(() => setShown(currentVersion), [currentVersion]);
  const version = versions.find((v) => v.number === shown) ?? versions[versions.length - 1]!;
  const older = shown < currentVersion;
  const writable = canComment && !older;

  const [comments, setComments] = useState<FileComment[]>([]);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [pending, setPending] = useState<Anchor | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const pageInView = useRef(1);
  const [duration, setDuration] = useState(0);
  const onPageInView = useCallback((n: number) => void (pageInView.current = n), []);

  const load = useCallback(async () => {
    const r = await fetch(`${api}/comments`);
    if (r.ok) setComments((await r.json()).comments);
  }, [api]);
  useEffect(() => {
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  // Pins are numbered in order among this version's pinned threads.
  const pins = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of comments) if (c.version === shown && c.x != null && c.y != null) m.set(c.id, m.size + 1);
    return m;
  }, [comments, shown]);
  const visible = comments.filter((c) => filter === "all" || c.status !== "RESOLVED");

  const post = async (body: string, parentId?: string) => {
    setError("");
    const r = await fetch(`${api}/comments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body, parentId, version: currentVersion, ...(!parentId && pending && { anchor: pending }) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error ?? "Couldn't post.");
    await load();
  };
  const setStatus = async (id: string, status: "OPEN" | "RESOLVED") => {
    await fetch(`${api}/comments/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    await load();
  };

  /** Where a new comment is anchored when the box is focused without a pin. */
  const startComment = () => {
    if (!writable || pending) return;
    if (kind === "video" && video.current) {
      video.current.pause();
      setPending({ timecode: Math.round(video.current.currentTime * 10) / 10 });
    }
    if (kind === "pdf") setPending({ page: pageInView.current });
  };
  const pick = (a: Anchor) => {
    if (!writable) return;
    setPending(a);
    setTimeout(() => box.current?.focus(), 30);
  };
  const show = (c: FileComment) => {
    setActive(c.id);
    if (c.version !== shown && versions.some((v) => v.number === c.version)) setShown(c.version!);
    if (c.timecode != null && video.current) {
      video.current.currentTime = c.timecode;
      video.current.pause();
    }
    setTimeout(() => {
      const el = document.getElementById(`pin-${c.id}`) ?? (c.page != null ? document.getElementById(`page-${c.page}`) : null);
      el?.scrollIntoView({ block: el.id.startsWith("pin-") ? "center" : "start", behavior: "smooth" });
    }, 60);
  };
  const focusThread = (id: string) => {
    setActive(id);
    document.getElementById(`thread-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const pinButtons = (page?: number) =>
    comments
      .filter((c) => pins.has(c.id) && (page === undefined || c.page === page) && (filter === "all" || c.status !== "RESOLVED"))
      .map((c) => (
        <button
          key={c.id}
          id={`pin-${c.id}`}
          type="button"
          aria-label={`Pin ${pins.get(c.id)}: ${c.authorName}`}
          onClick={(e) => (e.stopPropagation(), focusThread(c.id))}
          style={{ left: `${c.x! * 100}%`, top: `${c.y! * 100}%` }}
          className={`absolute z-10 grid h-7 w-7 -translate-x-1/2 -translate-y-full place-items-center rounded-full rounded-bl-none border-2 border-white text-[12px] font-bold text-white shadow-md ${c.id === active ? "bg-amber-500" : c.status === "RESOLVED" ? "bg-emerald-700" : "bg-[#2a3fb8]"}`}
        >
          {pins.get(c.id)}
        </button>
      ));
  const pendingPin = (page?: number) =>
    pending?.x != null && (page === undefined || pending.page === page) ? (
      <span aria-hidden style={{ left: `${pending.x * 100}%`, top: `${pending.y! * 100}%` }} className="absolute z-10 h-7 w-7 -translate-x-1/2 -translate-y-full rounded-full rounded-bl-none border-2 border-white bg-amber-500 shadow-md" />
    ) : null;
  const pointOf = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[1fr_380px]">
      <div className="flex min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2">
          {versions.length > 1 ? (
            <>
              <label htmlFor="fr-version" className="sr-only">
                Version
              </label>
              <select id="fr-version" className="field h-8 w-auto py-0 text-[12.5px]" value={shown} onChange={(e) => (setShown(Number(e.target.value)), setPending(null))}>
                {[...versions].reverse().map((v) => (
                  <option key={v.number} value={v.number}>
                    {v.number === currentVersion ? `Current version (${v.number})` : `Version ${v.number}`} · {shortDate(v.createdAt, hydrated)}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <span className="text-[12.5px] text-ink-3">Version 1</span>
          )}
          <span className="truncate text-[12.5px] text-ink-3">{version.name}</span>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">{toolbar}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-canvas p-4" data-testid="file-stage">
          {kind === "video" && (
            <div className="mx-auto max-w-5xl">
              <video
                key={version.src}
                ref={video}
                src={version.src}
                controls
                playsInline
                preload="metadata"
                className="w-full rounded-xl bg-black shadow-sm"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              />
              {duration > 0 && (
                <div role="group" className="relative mt-3 h-7 rounded-md bg-white ring-1 ring-line" aria-label="Comments on the timeline">
                  {comments
                    .filter((c) => c.version === shown && c.timecode != null && (filter === "all" || c.status !== "RESOLVED"))
                    .map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={`Comment at ${timeLabel(c.timecode!)} by ${c.authorName}`}
                        title={`${timeLabel(c.timecode!)} · ${c.authorName}`}
                        onClick={() => (show(c), focusThread(c.id))}
                        style={{ left: `${Math.min(100, (c.timecode! / duration) * 100)}%` }}
                        className={`absolute top-1 h-5 w-2.5 -translate-x-1/2 rounded-sm ${c.id === active ? "bg-amber-500" : c.status === "RESOLVED" ? "bg-emerald-700" : "bg-[#2a3fb8]"}`}
                      />
                    ))}
                </div>
              )}
            </div>
          )}
          {kind === "image" && (
            <div className="mx-auto w-fit max-w-full">
              <div className={`relative ${writable ? "cursor-crosshair" : ""}`} onClick={(e) => writable && pick(pointOf(e))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={version.src} src={version.src} alt={version.name} className="block max-h-[calc(100dvh-180px)] max-w-full rounded-lg shadow-sm" draggable={false} />
                {pinButtons()}
                {pendingPin()}
              </div>
            </div>
          )}
          {kind === "pdf" && <PdfPages key={version.src} src={version.src} writable={writable} onPick={(page, p) => pick({ page, ...p })} onPageInView={onPageInView} pins={pinButtons} pending={pendingPin} pointOf={pointOf} />}
        </div>
      </div>

      <aside className="flex min-h-0 flex-col border-l border-line bg-white" aria-label="Comments">
        <div className="border-b border-line p-3">
          {older ? (
            <p role="status" className="text-[13px] text-ink-2">
              You’re viewing version {shown}, an earlier version. Comments are made on the current version.{" "}
              <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => setShown(currentVersion)}>
                Go to the current version
              </button>
            </p>
          ) : !canComment ? (
            <p className="text-[13px] text-ink-2">{closedNote ?? "You can read the conversation but not add to it."}</p>
          ) : (
            <form
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await post(draft);
                  setDraft("");
                  setPending(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Couldn't post.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="flex min-h-7 items-center justify-between gap-2">
                <p className="truncate text-[12px] text-ink-3" data-testid="anchor">
                  {pending ? anchorLabel(pending) || "General comment" : kind === "video" ? "Pauses the video and comments at that moment." : "Click the file to pin a comment, or write a general one."}
                </p>
                {pending && (
                  <button type="button" className="btn-ghost h-7 px-1.5" aria-label="Make it a general comment" title="General comment (no time, page or pin)" onClick={() => setPending({})}>
                    <X size={14} />
                  </button>
                )}
              </div>
              <label htmlFor="fr-draft" className="sr-only">
                Your comment
              </label>
              <textarea id="fr-draft" ref={box} rows={3} className="field h-auto resize-y py-2 text-[13.5px]" placeholder="What should change, and why?" value={draft} onFocus={startComment} onChange={(e) => setDraft(e.target.value)} />
              {error && (
                <p role="alert" className="text-[12.5px] text-red-700">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-1.5">
                {(pending || draft) && (
                  <button type="button" className="btn-ghost h-8" onClick={() => (setPending(null), setDraft(""), setError(""))}>
                    Cancel
                  </button>
                )}
                <button className="btn-primary h-8" disabled={busy || !draft.trim()}>
                  Post comment
                </button>
              </div>
            </form>
          )}
        </div>
        <div className="flex items-center justify-between px-3 pt-3">
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold">
            <MessagesSquare size={15} /> Comments
          </h2>
          <div role="radiogroup" aria-label="Show comments" className="inline-flex rounded-lg bg-canvas p-0.5 text-[12px]">
            {(["open", "all"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={filter === s} onClick={() => setFilter(s)} className={`h-7 rounded-md px-2.5 font-semibold ${filter === s ? "bg-white shadow-sm" : "text-ink-3"}`}>
                {s === "open" ? "Open" : "All"}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {visible.length === 0 && <p className="py-8 text-center text-[13px] text-ink-3">{comments.length ? "No open comments." : "No comments yet."}</p>}
          {visible.map((c) => {
            const where = anchorLabel(c, c.version === shown ? pins.get(c.id) : undefined);
            return (
              <div key={c.id} id={`thread-${c.id}`}>
                <Thread
                  c={{ ...c, context: where || null }}
                  active={c.id === active}
                  onShow={where ? () => show(c) : undefined}
                  onReply={canComment ? (b) => post(b, c.id) : undefined}
                  onStatus={canResolve ? (s) => setStatus(c.id, s) : undefined}
                />
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

/** A PDF drawn page by page with pdf.js (pages render as they scroll into view), each page a pin surface. */
function PdfPages({ src, writable, onPick, onPageInView, pins, pending, pointOf }: {
  src: string;
  writable: boolean;
  onPick: (page: number, p: { x: number; y: number }) => void;
  onPageInView: (page: number) => void;
  pins: (page: number) => ReactNode;
  pending: (page: number) => ReactNode;
  pointOf: (e: React.MouseEvent<HTMLElement>) => { x: number; y: number };
}) {
  const [doc, setDoc] = useState<import("pdfjs-dist").PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let off = false;
    // The loading task owns the document and its worker (destroying it also cancels a download in progress).
    let task: import("pdfjs-dist").PDFDocumentLoadingTask | null = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        task = pdfjs.getDocument({ url: src });
        const loaded = await task.promise;
        const s: { w: number; h: number }[] = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const vp = (await loaded.getPage(i)).getViewport({ scale: 1 });
          s.push({ w: vp.width, h: vp.height });
        }
        if (!off) (setDoc(loaded), setSizes(s));
      } catch {
        if (!off) setError("This PDF couldn't be opened.");
      }
    })();
    return () => {
      off = true;
      void task?.destroy();
    };
  }, [src]);
  if (error)
    return (
      <p role="alert" className="py-10 text-center text-sm text-red-700">
        {error}
      </p>
    );
  if (!doc) return <p className="py-10 text-center text-sm text-ink-3">Opening the PDF…</p>;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {sizes.map((s, i) => (
        <PdfPage key={i} doc={doc} n={i + 1} size={s} writable={writable} onPick={onPick} onInView={onPageInView} pins={pins} pending={pending} pointOf={pointOf} />
      ))}
    </div>
  );
}

function PdfPage({ doc, n, size, writable, onPick, onInView, pins, pending, pointOf }: {
  doc: import("pdfjs-dist").PDFDocumentProxy;
  n: number;
  size: { w: number; h: number };
  writable: boolean;
  onPick: (page: number, p: { x: number; y: number }) => void;
  onInView: (page: number) => void;
  pins: (page: number) => ReactNode;
  pending: (page: number) => ReactNode;
  pointOf: (e: React.MouseEvent<HTMLElement>) => { x: number; y: number };
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) setNear(true);
          if (e.intersectionRatio > 0.5) onInView(n);
        }),
      { rootMargin: "600px 0px", threshold: [0, 0.5] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [n, onInView]);
  useEffect(() => {
    if (!near || !canvas.current) return;
    let task: { cancel: () => void } | null = null;
    (async () => {
      const page = await doc.getPage(n);
      const width = Math.min(1600, (wrap.current?.clientWidth ?? 900) * (window.devicePixelRatio || 1));
      const vp = page.getViewport({ scale: width / size.w });
      const c = canvas.current!;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      const t = page.render({ canvas: c, viewport: vp });
      task = t;
      await t.promise.catch(() => {});
    })();
    return () => task?.cancel();
  }, [near, doc, n, size.w]);
  return (
    <div id={`page-${n}`} className="relative" data-page={n}>
      <p className="mb-1 text-[11.5px] font-semibold text-ink-3">Page {n}</p>
      <div ref={wrap} className={`relative w-full bg-white shadow-sm ring-1 ring-black/5 ${writable ? "cursor-crosshair" : ""}`} style={{ aspectRatio: `${size.w} / ${size.h}` }} onClick={(e) => writable && onPick(n, pointOf(e))}>
        <canvas ref={canvas} className="block h-full w-full" aria-label={`Page ${n}`} role="img" />
        {pins(n)}
        {pending(n)}
      </div>
    </div>
  );
}
