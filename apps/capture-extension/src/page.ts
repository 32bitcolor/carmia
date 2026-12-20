/**
 * The isolated-world side of capture fidelity, used by the capture bar (content.ts) and by every frame
 * (frames.ts):
 *
 * - talks to the page patches (patches/*) over synchronous DOM events: fonts added from script, the
 *   bytes behind blob: URLs, patch statistics;
 * - finds closed shadow roots, in this frame and in same-origin child frames (through their own
 *   frames.ts, since chrome.dom only takes this frame's elements);
 * - gives cross-origin frames a key (data-cf-frame) so the service worker can stitch their own
 *   captures in, and records where each one sits for click points.
 */
import type { SerializeOptions } from "./serialize";

export const REQ = "__cf_capture_req";
export const RES = "__cf_capture_res";

/** What frames.ts puts on each frame's (isolated-world) window. */
export interface FrameHelper {
  token: string;
  /** The key a child frame (its window) introduced itself with. */
  childToken(win: Window | null): string | undefined;
  /** This frame's closed shadow roots (chrome.dom works only on a frame's own elements). */
  shadowRootOf(el: Element): ShadowRoot | null;
}
declare global {
  interface Window {
    __carmiaFrames?: FrameHelper;
  }
}

export const helperOf = (win: Window | null | undefined): FrameHelper | undefined => {
  try {
    return win?.__carmiaFrames;
  } catch {
    return undefined; // cross-origin
  }
};

let seq = 0;

/** Ask the page patches synchronously; every patch that serves `kind` answers. */
export function askAll(doc: Document, kind: string, arg?: unknown): unknown[] {
  const id = ++seq;
  const out: unknown[] = [];
  const on = (e: Event) => {
    try {
      const r = JSON.parse(String((e as CustomEvent).detail)) as { id: number; data: unknown };
      if (r.id === id) out.push(r.data);
    } catch {
      /* not ours */
    }
  };
  doc.addEventListener(RES, on);
  try {
    doc.dispatchEvent(new CustomEvent(REQ, { detail: JSON.stringify({ id, kind, arg }) }));
  } finally {
    doc.removeEventListener(RES, on);
  }
  return out;
}

/** Ask the page patches for something that may arrive later (null on timeout or no answer). */
export function ask<T>(doc: Document, kind: string, arg: unknown, timeout = 4000): Promise<T | null> {
  const id = ++seq;
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: T | null) => {
      if (done) return;
      done = true;
      doc.removeEventListener(RES, on);
      clearTimeout(t);
      resolve(v);
    };
    const on = (e: Event) => {
      try {
        const r = JSON.parse(String((e as CustomEvent).detail)) as { id: number; data: T | null };
        if (r.id === id) finish(r.data);
      } catch {
        /* not ours */
      }
    };
    const t = setTimeout(() => finish(null), timeout);
    doc.addEventListener(RES, on);
    doc.dispatchEvent(new CustomEvent(REQ, { detail: JSON.stringify({ id, kind, arg }) }));
    // No patch serves this kind (patches off): nothing answered synchronously and nothing will.
    if (!done && !askAll(doc, "stats").length) finish(null);
  });
}

/** A closed shadow root of one of this frame's HTML elements. */
export function closedRoot(el: Element): ShadowRoot | null {
  if (el.namespaceURI !== "http://www.w3.org/1999/xhtml" || !(el instanceof HTMLElement)) return null;
  try {
    return (chrome.dom?.openOrClosedShadowRoot?.(el) as ShadowRoot | null) ?? null;
  } catch {
    return null;
  }
}

/** Documents of this frame and every same-origin frame inside it. */
export function sameOriginDocs(doc: Document): Document[] {
  const out = [doc];
  const visit = (root: Document | ShadowRoot) => {
    for (const el of Array.from(root.querySelectorAll("*"))) {
      const sr = (el as HTMLElement).shadowRoot ?? (el.ownerDocument === document ? closedRoot(el) : null);
      if (sr) visit(sr);
      if (el.tagName === "IFRAME" || el.tagName === "FRAME") {
        try {
          const d = (el as HTMLIFrameElement).contentDocument;
          if (d?.documentElement) out.push(d), visit(d);
        } catch {
          /* cross-origin */
        }
      }
    }
  };
  visit(doc);
  return out;
}

/** Where a frame's content area sits in this frame's viewport (through same-origin frames above it). */
export function frameBox(frame: Element): { x: number; y: number } {
  const r = frame.getBoundingClientRect();
  const cs = getComputedStyle(frame);
  let x = r.left + frame.clientLeft + parseFloat(cs.paddingLeft || "0");
  let y = r.top + frame.clientTop + parseFloat(cs.paddingTop || "0");
  let outer: Element | null = null;
  try {
    outer = frame.ownerDocument.defaultView?.frameElement ?? null;
  } catch {
    outer = null;
  }
  if (outer && outer.ownerDocument !== frame.ownerDocument) {
    const o = frameBox(outer);
    x += o.x;
    y += o.y;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

export interface Fidelity {
  options: Partial<SerializeOptions>;
  /** Where each keyed cross-origin frame sits (filled while serializing). */
  boxes: Record<string, { x: number; y: number }>;
}

/** Serializer options for fidelity: closed roots everywhere, frame keys, fonts from script, hover. */
export function fidelity(markHover: boolean): Fidelity {
  const boxes: Fidelity["boxes"] = {};
  const options: Partial<SerializeOptions> = {
    markHover,
    shadowRootOf: (el) => (el.ownerDocument === document ? closedRoot(el) : helperOf(el.ownerDocument.defaultView)?.shadowRootOf(el) ?? null),
    frameKey: (frame) => {
      let win: Window | null = null;
      try {
        win = frame.contentWindow;
      } catch {
        return undefined;
      }
      const key = helperOf(frame.ownerDocument.defaultView)?.childToken(win);
      if (key) boxes[key] = frameBox(frame);
      return key;
    },
    headCss: (doc) => askAll(doc, "fonts").filter((c) => typeof c === "string").join(""),
  };
  return { options, boxes };
}

const BLOB_URL = /blob:https?:\/\/[^"'\s)<>&]+/g;

function dataUrl(type: string, b64: string) {
  return `data:${type || "application/octet-stream"};base64,${b64}`;
}

async function fetchBlob(url: string): Promise<string | null> {
  try {
    const b = await (await fetch(url)).blob();
    const buf = new Uint8Array(await b.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return dataUrl(b.type, btoa(s));
  } catch {
    return null; // revoked, and no patch kept it
  }
}

/** The bytes behind every blob: URL in a capture, as data: URLs (the page patch keeps revoked ones). */
export async function blobFiles(html: string, doc: Document = document): Promise<Record<string, string>> {
  const urls = [...new Set(html.match(BLOB_URL) ?? [])];
  if (!urls.length) return {};
  const docs = sameOriginDocs(doc);
  const out: Record<string, string> = {};
  await Promise.all(
    urls.map(async (url) => {
      for (const d of docs) {
        const r = await ask<{ type: string; b64: string }>(d, "blob", url);
        if (r) return void (out[url] = dataUrl(r.type, r.b64));
      }
      const f = await fetchBlob(url);
      if (f) out[url] = f;
    }),
  );
  return out;
}

/** Statistics from the page patches (for the debug log). */
export function patchStats(doc: Document = document): unknown[] {
  return askAll(doc, "stats");
}

/** The path from a document's root element to an element (child indexes; "s" enters a shadow root). */
export function pathTo(el: Element): (number | "s")[] {
  const path: (number | "s")[] = [];
  for (let n: Element = el; ; ) {
    const parent = n.parentNode;
    if (!parent || parent.nodeType === Node.DOCUMENT_NODE) break;
    if (parent instanceof ShadowRoot || parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      path.push(Array.prototype.indexOf.call((parent as ShadowRoot).children, n), "s");
      n = (parent as ShadowRoot).host;
    } else {
      path.push(Array.prototype.indexOf.call((parent as Element).children, n));
      n = parent as Element;
    }
  }
  return path.reverse();
}

/** All frames reachable from this document (through shadow roots and same-origin frames). */
function allFrames(doc: Document): HTMLIFrameElement[] {
  const out: HTMLIFrameElement[] = [];
  for (const d of sameOriginDocs(doc)) {
    const visit = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll("*"))) {
        if (el.tagName === "IFRAME" || el.tagName === "FRAME") out.push(el as HTMLIFrameElement);
        const sr = (el as HTMLElement).shadowRoot ?? (d === document ? closedRoot(el) : helperOf(d.defaultView)?.shadowRootOf(el) ?? null);
        if (sr) visit(sr);
      }
    };
    visit(d);
  }
  return out;
}

/**
 * A click inside a frame, seen from the top: the element (when the frame is same-origin, so the top's
 * capture holds it) and the point in the top's viewport. Null when the frame can't be found.
 */
export function resolveFrameClick(m: { token: string; path: (number | "s")[]; x: number; y: number }): { target: Element | null; point: { x: number; y: number } } | null {
  for (const f of allFrames(document)) {
    let win: Window | null = null;
    try {
      win = f.contentWindow;
    } catch {
      continue;
    }
    if (helperOf(f.ownerDocument.defaultView)?.childToken(win) !== m.token) continue;
    const box = frameBox(f);
    const point = { x: box.x + m.x, y: box.y + m.y };
    let d: Document | null = null;
    try {
      d = f.contentDocument;
    } catch {
      d = null;
    }
    if (!d?.documentElement) return { target: null, point };
    let el: Element | null = d.documentElement;
    let inShadow = false;
    for (const step of m.path) {
      if (!el) break;
      if (step === "s") {
        const sr: ShadowRoot | null = (el as HTMLElement).shadowRoot ?? helperOf(d.defaultView)?.shadowRootOf(el) ?? null;
        el = sr ? (sr as unknown as Element) : null;
        inShadow = true;
        continue;
      }
      el = (el.children[step] as Element | undefined) ?? null;
      inShadow = false;
    }
    return { target: inShadow ? null : el, point };
  }
  return null;
}
