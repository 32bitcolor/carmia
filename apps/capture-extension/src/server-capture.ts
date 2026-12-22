/**
 * Server recapture (apps/renderer/recapture.mjs): the extension's capture, run by Carmia's server browser in the
 * page it opened. The same serializer, fidelity options, blob: files and CSS handling as a capture in Chrome, so a
 * server recapture is the same cf-capture/1 screen. Exposed as window[Symbol.for("carmia.serverCapture")].
 */
import { assetUrls, fillSheets } from "../../../packages/capture/src/assets";
import { rewriteStates } from "./css-states";
import { blobFiles, fidelity, patchStats } from "./page";
import { absoluteCssUrls, serialize } from "./serialize";

// page.ts reaches closed shadow roots through chrome.dom (a content script's API): give it the server's own.
const roots = (globalThis as unknown as Record<symbol, WeakMap<Element, ShadowRoot> | undefined>)[Symbol.for("carmia.closedRoots")];
const g = globalThis as unknown as { chrome?: { dom?: { openOrClosedShadowRoot?: (el: Element) => ShadowRoot | null } } };
if (!g.chrome) Object.defineProperty(globalThis, "chrome", { value: {}, configurable: true, writable: true });
if (!g.chrome!.dom) g.chrome!.dom = { openOrClosedShadowRoot: (el) => el.shadowRoot ?? roots?.get(el) ?? null };

const api = {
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
