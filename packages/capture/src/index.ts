export * from "./assets";
export * from "./render";
export { captureSandbox } from "./sandbox";
export * from "./ops";
export { applyOpsToDocument, isCaptureOp, parseOps, redactText, videoEmbed, type ApplyOptions } from "./apply";
export { outline, outlineText, findMatches, resolveAnchor, implicitRole, type Outline, type OutlineNode, type OutlineOptions, type FindMatch, type FindOptions, type AnchorCandidate } from "./outline";
export { formatDate, parseDate, shiftDate, freshenDates, type DateSpec, type DateOffset } from "./dates";
export { attachCapturePlayer, applyScrollOffsets, scrollerFor, type CapturePlayer, type PlayerOptions } from "./player";
export { CaptureTree, serialize, parseHtml, setHtmlParser } from "./dom";
export { normalizeColor, parseColor } from "./css";
export * from "./policy";

/** A capture as the extension sends it (cf-capture/1). */
export interface CaptureUpload {
  format: "cf-capture/1";
  url: string;
  title: string;
  viewport: { width: number; height: number; dpr: number };
  /** Sanitized document; files referred to as cf-asset:<sha256>; every element has data-cf. */
  html: string;
  scroll: { cf: string; x: number; y: number }[];
  /** Click to capture: the element clicked right after the snapshot (the step's anchor). */
  click: { cf: string; x: number; y: number } | null;
  assets: { sha256: string; mime: string }[];
  capturedAt: string;
  extension: string;
}

/** Limits the server enforces. */
export const CAPTURE_LIMITS = {
  /** Stored HTML (uncompressed). */
  html: 40 * 1024 * 1024,
  /** One asset. */
  asset: 20 * 1024 * 1024,
} as const;

/** Restore recorded scroll positions in a rendered capture (viewers call this once the frame loads). */
export function restoreScroll(doc: Document, scroll: CaptureUpload["scroll"]) {
  for (const s of scroll) {
    const el = findCf(doc, s.cf);
    if (!el) continue;
    // "instant": an app's own scroll-behavior: smooth would leave it part way.
    pageScroller(el).scrollTo({ left: s.x, top: s.y, behavior: "instant" });
  }
}

/** A document's root scrolls through its scrollingElement (the body, in quirks mode). */
const pageScroller = (el: Element) => (el === el.ownerDocument.documentElement ? (el.ownerDocument.scrollingElement ?? el) : el);

/**
 * Where everything in a rendered capture is scrolled to right now, frames and shadow roots included: the view, for
 * saving exactly what's on screen. Restore it with restoreScroll; whatever isn't listed is at its start.
 */
export function readScroll(doc: Document): CaptureUpload["scroll"] {
  const out: CaptureUpload["scroll"] = [];
  const walk = (root: Document | ShadowRoot) => {
    for (const el of Array.from(root.querySelectorAll("*"))) {
      const cf = el.getAttribute("data-cf");
      const s = pageScroller(el);
      if (cf && (s.scrollLeft || s.scrollTop)) out.push({ cf, x: Math.round(s.scrollLeft * 100) / 100, y: Math.round(s.scrollTop * 100) / 100 });
      if (el.shadowRoot) walk(el.shadowRoot);
      if (el.tagName === "IFRAME") {
        try {
          const d = (el as HTMLIFrameElement).contentDocument;
          if (d) walk(d);
        } catch {
          /* cross-origin */
        }
      }
    }
  };
  walk(doc);
  return out;
}

/** Put a view back exactly: everything to its start, then the listed positions. */
export function setView(doc: Document, view: CaptureUpload["scroll"]) {
  const want = new Set(view.map((s) => s.cf));
  restoreScroll(doc, [...readScroll(doc).filter((s) => !want.has(s.cf)).map((s) => ({ cf: s.cf, x: 0, y: 0 })), ...view]);
}

/** An element's box, cut to what its scrolling ancestors and the window show of it; null when it's out of sight. */
export function visibleBox(el: Element): { x: number; y: number; w: number; h: number } | null {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  if (!win) return null;
  const r = el.getBoundingClientRect();
  let [l, t, rt, b] = [Math.max(r.left, 0), Math.max(r.top, 0), Math.min(r.right, win.innerWidth), Math.min(r.bottom, win.innerHeight)];
  for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
    if (win.getComputedStyle(p).overflow === "visible") continue;
    const c = p.getBoundingClientRect();
    [l, t, rt, b] = [Math.max(l, c.left), Math.max(t, c.top), Math.min(rt, c.right), Math.min(b, c.bottom)];
  }
  return rt - l > 1 && b - t > 1 ? { x: l, y: t, w: rt - l, h: b - t } : null;
}

/** The element with a data-cf id, searching shadow roots and same-origin frames. */
export function findCf(doc: Document | ShadowRoot, cf: string): Element | null {
  const hit = doc.querySelector(`[data-cf="${cf}"]`);
  if (hit) return hit;
  for (const el of Array.from(doc.querySelectorAll("*"))) {
    const sr = (el as HTMLElement).shadowRoot;
    if (sr) {
      const f = findCf(sr, cf);
      if (f) return f;
    }
    if (el.tagName === "IFRAME") {
      try {
        const d = (el as HTMLIFrameElement).contentDocument;
        const f = d && findCf(d, cf);
        if (f) return f;
      } catch {
        /* cross-origin */
      }
    }
  }
  return null;
}
export * from "./reanchor";
export * from "./click-safety";
export * from "./path";
