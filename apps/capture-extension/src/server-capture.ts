/**
 * Server recapture (apps/renderer/recapture.mjs): the extension's capture, run by Carmia's server browser in the
 * page it opened. The same serializer, fidelity options, blob: files and CSS handling as a capture in Chrome, so a
 * server recapture is the same cf-capture/1 screen. Exposed as window[Symbol.for("carmia.serverCapture")].
 */
import { assetUrls, fillSheets } from "../../../packages/capture/src/assets";
import { clickVerdict, CONTROL, labelOf, type Verdict } from "../../../packages/capture/src/click-safety";
import { findElement, type ElementPrint } from "../../../packages/capture/src/reanchor";
import { rewriteStates } from "./css-states";
import { blobFiles, fidelity, patchStats } from "./page";
import { absoluteCssUrls, serialize } from "./serialize";

// page.ts reaches closed shadow roots through chrome.dom (a content script's API): give it the server's own.
const roots = (globalThis as unknown as Record<symbol, WeakMap<Element, ShadowRoot> | undefined>)[Symbol.for("carmia.closedRoots")];
const g = globalThis as unknown as { chrome?: { dom?: { openOrClosedShadowRoot?: (el: Element) => ShadowRoot | null } } };
if (!g.chrome) Object.defineProperty(globalThis, "chrome", { value: {}, configurable: true, writable: true });
if (!g.chrome!.dom) g.chrome!.dom = { openOrClosedShadowRoot: (el) => el.shadowRoot ?? roots?.get(el) ?? null };

const shadowOf = (el: Element) => el.shadowRoot ?? roots?.get(el) ?? null;
/** Every element on the page, shadow roots included. */
function everything(root: Document | ShadowRoot, out: Element[] = []): Element[] {
  for (const el of Array.from(root.querySelectorAll("*"))) {
    out.push(el);
    const s = shadowOf(el);
    if (s) everything(s, out);
  }
  return out;
}
const boxOf = (el: Element) => el.getBoundingClientRect();
const shown = (el: Element) => {
  const b = boxOf(el);
  return b.width > 0 && b.height > 0 && (el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true);
};
/** What's really on top at a point, through shadow roots. */
function topAt(x: number, y: number): Element | null {
  let el = document.elementFromPoint(x, y);
  for (let s = el && shadowOf(el); s; s = el && shadowOf(el)) {
    const inner = s.elementFromPoint(x, y);
    if (!inner || inner === el) break;
    el = inner;
  }
  return el;
}
const holds = (outer: Element, inner: Element | null): boolean => {
  for (let e: Element | null = inner; e; e = e.parentElement ?? ((e.getRootNode() as Partial<ShadowRoot>).host ?? null)) if (e === outer) return true;
  return false;
};

export type Located = { found: false } | { found: true; label: string; verdict: Verdict; covered: boolean; x: number; y: number };

const api = {
  /** Find something that was clicked once, as the page is now, bring it into view, and judge whether clicking it is safe. */
  locate(print: ElementPrint): Located {
    const el = findElement(print, document, everything(document).filter(shown), shadowOf);
    if (!el) return { found: false };
    const control = el.closest(CONTROL) ?? el;
    control.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const b = boxOf(control);
    const x = Math.min(innerWidth - 1, Math.max(0, b.left + b.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, b.top + b.height / 2));
    const top = topAt(x, y);
    // What's on top is what gets the click, so that's what is judged too (a delete icon in the middle of a row).
    const mine = holds(control, top) || (!!top && holds(top, control));
    const verdict = clickVerdict(control);
    return { found: true, label: labelOf(control).slice(0, 60), covered: !mine, verdict: verdict.safe && top && mine ? clickVerdict(top) : verdict, x, y };
  },
  /** The words on the page, to tell which of two states looks more like the screen as it was. */
  words(): string[] {
    const out = new Set<string>();
    const add = (t: string) => t.toLowerCase().split(/[^\p{L}\p{N}]+/u).forEach((w) => w.length > 1 && out.size < 4000 && out.add(w));
    add(document.body?.innerText ?? "");
    for (const el of everything(document)) if (shadowOf(el)) for (const c of Array.from(shadowOf(el)!.children)) add((c as HTMLElement).innerText ?? "");
    return [...out];
  },
  /** Serialize the page as it is now (the same as a capture taken with Carmia Capture's shortcut). */
  async capture() {
    const fid = fidelity(false);
    const s = serialize(document, fid.options);
    const blobs = s.html.includes("blob:") ? await blobFiles(s.html).catch(() => ({})) : {};
    return {
      url: location.href,
      title: document.title,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      html: s.html,
      scroll: s.scroll,
      sheets: s.sheets,
      blobs,
      elements: s.elements,
      stats: patchStats(),
    };
  },
  /** Fill cross-origin stylesheets (as the extension's worker does), and list the files the screen loads. */
  finish(html: string, sheets: Record<string, string>) {
    const texts = new Map(Object.entries(sheets).map(([href, css]) => [href, rewriteStates(absoluteCssUrls(css, href))]));
    const out = fillSheets(html, texts);
    return { html: out, urls: [...assetUrls(out)] };
  },
};
Object.defineProperty(globalThis, Symbol.for("carmia.serverCapture"), { value: api, configurable: true });
