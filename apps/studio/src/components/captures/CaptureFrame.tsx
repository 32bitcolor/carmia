"use client";

import { useEffect, useRef, useState } from "react";
import { applyScrollOffsets, captureSandbox, findCf, readScroll, restoreScroll, setView, visibleBox } from "@carmia/capture";
import { Crop, RotateCcw } from "lucide-react";

export interface CaptureView {
  id: string;
  viewport: { width: number; height: number };
  scroll: { cf: string; x: number; y: number }[];
  click: { cf: string; x: number; y: number } | null;
  version: number;
}

/**
 * A capture shown at its own viewport size, scaled to the width it's given. The document loads in an
 * sandboxed iframe where nothing in it runs (see captureSandbox); allow-same-origin only lets this
 * component restore scroll positions, block navigation and find the anchor. Hover still works.
 */
/** `src`: another document of this capture to show (say, the recapture waiting: `/api/captures/<id>/render?recapture=1`). */
export function CaptureFrame({ capture, title, thumb = false, showAnchor = false, className = "", src, framing = false }: { /** Say that scrolling frames the saved image, with a way back. */ framing?: boolean; capture: CaptureView; title: string; thumb?: boolean; showAnchor?: boolean; className?: string; src?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const { width, height } = capture.viewport;
  /** Where it opened scrolled to, and whether it's been scrolled since. */
  const start = useRef<ReturnType<typeof readScroll>>([]);
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  const onLoad = () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    restoreScroll(doc, capture.scroll);
    applyScrollOffsets(Array.from(doc.querySelectorAll("[data-cf]")));
    start.current = readScroll(doc);
    // Nothing navigates or submits: clicks and form submits stop here (hover and scroll still work).
    const stop = (e: Event) => e.preventDefault();
    doc.addEventListener("click", stop, true);
    doc.addEventListener("submit", stop, true);
    doc.addEventListener("auxclick", stop, true);
    if (showAnchor && capture.click) {
      const el = findCf(doc, capture.click.cf);
      const at = { x: capture.click.x - 12, y: capture.click.y - 12, w: 24, h: 24 };
      const laidOut = !!el && el.getBoundingClientRect().width > 0;
      // The ring stays on its element as things scroll, and goes when it's out of sight.
      const place = () => setAnchor(laidOut ? visibleBox(el!) : at);
      place();
      let raf = 0;
      const onScroll = () => {
        setMoved(true);
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(place);
      };
      listen(doc, onScroll);
    } else if (framing) listen(doc, () => setMoved(true));
  };

  const reset = () => {
    const doc = frame.current?.contentDocument;
    if (doc) setView(doc, start.current);
    // (after the scroll events this makes)
    requestAnimationFrame(() => requestAnimationFrame(() => setMoved(false)));
  };

  const view = (
    <div ref={box} className={`relative w-full overflow-hidden bg-white ${className}`} style={{ height: scale ? height * scale : undefined, aspectRatio: scale ? undefined : `${width} / ${height}` }}>
      {scale > 0 && (
        <iframe
          ref={frame}
          data-capture={thumb ? undefined : capture.id}
          title={title}
          src={src ?? `/api/captures/${capture.id}/render?v=${capture.version}`}
          sandbox={captureSandbox()}
          loading="lazy"
          tabIndex={thumb ? -1 : undefined}
          aria-hidden={thumb || undefined}
          onLoad={onLoad}
          className="absolute left-0 top-0 origin-top-left border-0"
          style={{ width, height, transform: `scale(${scale})`, pointerEvents: thumb ? "none" : undefined }}
        />
      )}
      {anchor && scale > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-md ring-2 ring-[#ff7a59] ring-offset-2 ring-offset-white/0 motion-safe:animate-pulse"
          style={{ left: anchor.x * scale - 3, top: anchor.y * scale - 3, width: anchor.w * scale + 6, height: anchor.h * scale + 6 }}
        />
      )}
    </div>
  );
  if (!framing) return view;
  return (
    <>
      {view}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-line bg-canvas px-4 py-1.5 text-[13px] text-ink-2">
        <span className="flex items-center gap-2">
          <Crop className="size-4 shrink-0" aria-hidden="true" /> Scroll anything in the screen to frame it. Save as image saves exactly what you see.
        </span>
        {moved && (
          <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" onClick={reset}>
            <RotateCcw className="size-3.5" aria-hidden="true" /> Back to how it was captured
          </button>
        )}
      </div>
    </>
  );
}

/** Scrolling anywhere in the capture: every scroller, in its shadow roots and frames too (their events don't bubble out). */
function listen(doc: Document, fn: () => void) {
  const roots: (Document | ShadowRoot)[] = [];
  const walk = (root: Document | ShadowRoot) => {
    roots.push(root);
    for (const el of Array.from(root.querySelectorAll("*"))) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const d = el.tagName === "IFRAME" ? (el as HTMLIFrameElement).contentDocument : null;
      if (d) walk(d);
    }
  };
  walk(doc);
  // Not the scrolling done just now, to put it where it was captured.
  requestAnimationFrame(() => requestAnimationFrame(() => roots.forEach((r) => r.addEventListener("scroll", fn, { capture: true, passive: true }))));
}
