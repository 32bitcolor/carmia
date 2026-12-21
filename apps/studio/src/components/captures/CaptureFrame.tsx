"use client";

import { useEffect, useRef, useState } from "react";
import { findCf, restoreScroll } from "@carmia/capture";

export interface CaptureView {
  id: string;
  viewport: { width: number; height: number };
  scroll: { cf: string; x: number; y: number }[];
  click: { cf: string; x: number; y: number } | null;
  version: number;
}

/**
 * A capture shown at its own viewport size, scaled to the width it's given. The document loads in an
 * iframe sandboxed without allow-scripts (nothing in it runs); allow-same-origin only lets this
 * component restore scroll positions, block navigation and find the anchor. Hover still works.
 */
/** `src`: another document of this capture to show (say, the recapture waiting: `/api/captures/<id>/render?recapture=1`). */
export function CaptureFrame({ capture, title, thumb = false, showAnchor = false, className = "", src }: { capture: CaptureView; title: string; thumb?: boolean; showAnchor?: boolean; className?: string; src?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const { width, height } = capture.viewport;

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
    // Nothing navigates or submits: clicks and form submits stop here (hover and scroll still work).
    const stop = (e: Event) => e.preventDefault();
    doc.addEventListener("click", stop, true);
    doc.addEventListener("submit", stop, true);
    doc.addEventListener("auxclick", stop, true);
    if (showAnchor && capture.click) {
      const el = findCf(doc, capture.click.cf);
      const r = el?.getBoundingClientRect();
      setAnchor(r && r.width && r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: capture.click.x - 12, y: capture.click.y - 12, w: 24, h: 24 });
    }
  };

  return (
    <div ref={box} className={`relative w-full overflow-hidden bg-white ${className}`} style={{ height: scale ? height * scale : undefined, aspectRatio: scale ? undefined : `${width} / ${height}` }}>
      {scale > 0 && (
        <iframe
          ref={frame}
          title={title}
          src={src ?? `/api/captures/${capture.id}/render?v=${capture.version}`}
          sandbox="allow-same-origin"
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
}
