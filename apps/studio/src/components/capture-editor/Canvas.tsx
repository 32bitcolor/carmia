"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { captureSandbox } from "@carmia/capture";
import { MousePointerClick } from "lucide-react";
import { cfFromEvent } from "./dom";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const PAD = 24;

const sameBox = (a: Box | null, b: Box | null) => a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);

/**
 * The capture, live, in a script-free same-origin iframe scaled to fit, with the editor's own layer on top:
 * hover and selection outlines, the cursor hint and the floating toolbar. Nothing is drawn inside the
 * capture: outlines live in this layer, so the capture's DOM and styles stay exactly as stored.
 */
export function Canvas({
  src,
  viewport,
  title,
  selected,
  hovered,
  editing,
  picking,
  readOnly,
  onReady,
  onHover,
  onPick,
  onFrameKey,
  toolbar,
  label,
}: {
  src: string;
  viewport: { width: number; height: number };
  title: string;
  selected: HTMLElement | null;
  hovered: HTMLElement | null;
  /** The element being edited inline (clicks inside it are its own). */
  editing: HTMLElement | null;
  /** Picking a second element (tether, scroll sync): the prompt shown. */
  picking: string | null;
  readOnly: boolean;
  onReady: (doc: Document) => void;
  onHover: (el: HTMLElement | null) => void;
  onPick: (el: HTMLElement) => void;
  onFrameKey: (e: KeyboardEvent) => void;
  /** The floating toolbar for the selection (positioned here). `flip`: it sits low, so its menus open upward. */
  toolbar: ((flip: boolean) => ReactNode) | null;
  label: string;
}) {
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [selBox, setSelBox] = useState<Box | null>(null);
  const [hovBox, setHovBox] = useState<Box | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [barSize, setBarSize] = useState({ w: 0, h: 0 });

  // Latest callbacks for the listeners bound once per document.
  const cb = useRef({ onHover, onPick, onFrameKey, editing, readOnly });
  cb.current = { onHover, onPick, onFrameKey, editing, readOnly };

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = size.w ? Math.min(1, (size.w - PAD * 2) / viewport.width, (size.h - PAD * 2) / viewport.height) : 0;
  const fw = viewport.width * scale;
  const fh = viewport.height * scale;
  const offX = Math.max(PAD, (size.w - fw) / 2);
  const offY = Math.max(PAD, (size.h - fh) / 2);

  // Bind the capture's document: hover, pick, no navigation, keys back to the editor.
  const bind = (doc: Document) => {
    const stop = (e: Event) => {
      const ed = cb.current.editing;
      if (ed && ed.contains(e.target as Node)) return;
      e.preventDefault();
    };
    const over = (e: MouseEvent) => cb.current.onHover(cfFromEvent(e));
    const move = (e: MouseEvent) => setPointer({ x: e.clientX, y: e.clientY });
    const leave = () => (cb.current.onHover(null), setPointer(null));
    const down = (e: MouseEvent) => {
      const ed = cb.current.editing;
      if (ed && ed.contains(e.target as Node)) return;
      e.preventDefault();
      // Keep the keyboard with the editor (arrow keys, shortcuts) rather than the capture.
      area.current?.focus({ preventScroll: true });
    };
    const click = (e: MouseEvent) => {
      const ed = cb.current.editing;
      if (ed && ed.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      const el = cfFromEvent(e);
      if (el && !cb.current.readOnly) cb.current.onPick(el);
    };
    const key = (e: KeyboardEvent) => cb.current.onFrameKey(e);
    doc.addEventListener("mouseover", over, true);
    doc.addEventListener("mousemove", move, true);
    doc.documentElement.addEventListener("mouseleave", leave);
    doc.addEventListener("mousedown", down, true);
    doc.addEventListener("click", click, true);
    doc.addEventListener("auxclick", stop, true);
    doc.addEventListener("dblclick", stop, true);
    doc.addEventListener("submit", stop, true);
    doc.addEventListener("dragstart", stop, true);
    doc.addEventListener("keydown", key, true);
  };

  const loaded = useRef<Document | null>(null);
  const init = () => {
    const doc = frame.current?.contentDocument;
    if (!doc || doc === loaded.current || doc.URL === "about:blank") return;
    loaded.current = doc;
    bind(doc);
    onReady(doc);
  };
  // The frame can finish loading before React attaches onLoad (hydration): check once mounted too.
  useEffect(() => {
    if (frame.current?.contentDocument?.readyState === "complete") init();
  });

  // Measure the selection and hover every frame while there is one (scrolling, animations, edits all move them).
  useEffect(() => {
    if (!selected && !hovered) {
      setSelBox(null);
      setHovBox(null);
      return;
    }
    let raf = 0;
    const measure = (el: HTMLElement | null): Box | null => {
      if (!el || !el.isConnected) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left * scale, top: r.top * scale, width: r.width * scale, height: r.height * scale };
    };
    const tick = () => {
      const s = measure(selected);
      const h = hovered && hovered !== selected ? measure(hovered) : null;
      setSelBox((o) => (sameBox(o, s) ? o : s));
      setHovBox((o) => (sameBox(o, h) ? o : h));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [selected, hovered, scale]);

  // After every render: the bar's own size decides where it fits.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const b = bar.current;
    if (!b) return;
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    if (w !== barSize.w || h !== barSize.h) setBarSize({ w, h });
  });

  // The toolbar sits under the selection; above it when there's no room; inside it when neither fits.
  let barPos: { left: number; top: number } | null = null;
  // A selection with no box (hidden, or display:none inside): the toolbar waits at the top of the canvas.
  const ghost = !!selBox && selBox.width === 0 && selBox.height === 0;
  if (ghost && toolbar) barPos = { left: Math.max(8, (size.w - barSize.w) / 2), top: 12 };
  else if (selBox && toolbar) {
    const gap = 8;
    const sTop = offY + Math.max(0, selBox.top);
    const sBottom = offY + Math.min(fh, selBox.top + selBox.height);
    let top = sBottom + gap;
    if (top + barSize.h > size.h - 8) top = sTop - gap - barSize.h;
    if (top < 8) top = Math.min(size.h - barSize.h - 8, sTop + gap);
    let left = offX + selBox.left;
    left = Math.max(8, Math.min(left, size.w - barSize.w - 8));
    barPos = { left, top };
  }

  const showHint = !readOnly && !editing && hovBox && pointer && !picking;

  return (
    <div
      ref={area}
      tabIndex={0}
      role="region"
      aria-roledescription="capture canvas"
      aria-label={label}
      data-canvas=""
      data-selected={selected ? "" : undefined}
      className="relative min-h-0 flex-1 overflow-hidden bg-canvas outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 data-selected:focus-visible:ring-0"
      style={{ backgroundImage: "radial-gradient(rgb(0 0 0 / 0.07) 1px, transparent 1px)", backgroundSize: "16px 16px" }}
    >
      {scale > 0 && (
        <div className="absolute overflow-hidden rounded-md bg-white shadow-[0_1px_2px_rgb(0_0_0/0.06),0_12px_40px_-12px_rgb(0_0_0/0.28)] ring-1 ring-black/[0.06]" style={{ left: offX, top: offY, width: fw, height: fh }}>
          <iframe
            ref={frame}
            key={src}
            title={title}
            src={src}
            sandbox={captureSandbox()}
            onLoad={init}
            tabIndex={-1}
            className="absolute left-0 top-0 origin-top-left border-0"
            style={{ width: viewport.width, height: viewport.height, transform: `scale(${scale})`, cursor: picking ? "crosshair" : readOnly ? "default" : "pointer" }}
          />
          {/* The editor's layer: never takes the mouse (the capture underneath does). */}
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {hovBox && <div className={`absolute rounded-[3px] border ${picking ? "border-2 border-amber-500 bg-amber-400/10" : "border-[#2f6fed] bg-[#2f6fed]/[0.06]"}`} style={hovBox} />}
            {selBox && !ghost && (
              <div className="absolute rounded-[3px] outline-2 outline-offset-1 outline-[#2f6fed]" style={{ ...selBox, outlineStyle: editing ? "dashed" : "solid", outlineOffset: selBox.left <= 1 || selBox.top <= 1 || selBox.left + selBox.width >= fw - 1 || selBox.top + selBox.height >= fh - 1 ? -2 : 1 }} />
            )}
          </div>
        </div>
      )}
      {showHint && (
        <div aria-hidden="true" className="pointer-events-none absolute z-10 flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap text-white shadow-lg" style={{ left: offX + pointer.x * scale + 14, top: offY + pointer.y * scale + 16 }}>
          <MousePointerClick size={12} /> Click to edit an element
        </div>
      )}
      {picking && (
        <div role="status" className="absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full bg-amber-100 px-3.5 py-1.5 text-[12.5px] font-medium text-amber-950 shadow ring-1 ring-amber-300">
          {picking} · <span className="text-amber-800">Esc to cancel</span>
        </div>
      )}
      {toolbar && (
        <div ref={bar} className="absolute z-20" style={barPos ? { left: barPos.left, top: barPos.top } : { left: -9999, top: 0, visibility: "hidden" }}>
          {toolbar(!!barPos && barPos.top > size.h / 2)}
        </div>
      )}
    </div>
  );
}
