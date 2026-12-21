export * from "./assets";
export * from "./render";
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
    if (el === doc.documentElement) (doc.scrollingElement ?? el).scrollTo(s.x, s.y);
    else el.scrollTo(s.x, s.y);
  }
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
