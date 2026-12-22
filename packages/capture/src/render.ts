/**
 * Turn a stored capture into the document a viewer shows (the studio's editor and the course
 * player), safely:
 *
 * - `cf-asset:<sha>` references become real asset URLs.
 * - Anything executable that got in anyway is removed again (defense in depth: viewers also load
 *   captures under a CSP with no script source, in an iframe sandboxed without allow-scripts except
 *   where that breaks the browser's events: see sandbox.ts).
 * - `:defined` selectors are made to match, since no custom element is ever defined without scripts
 *   (otherwise the common `x-el:not(:defined) { display: none }` hides whole apps).
 * - A CSP <meta> limits every load to Carmia's own assets: nothing leaks to, or loads from, elsewhere.
 *
 * Viewers handle clicks themselves (preventDefault on the document): links keep their href for
 * styling but never navigate.
 */
import { mapHtml } from "./assets";
import { OP_ATTRS } from "./ops";

export interface RenderOptions {
  /** URL for an uploaded asset, e.g. sha => `/api/captures/assets/${sha}`. */
  assetUrl: (sha256: string) => string;
  /** Origin the assets come from, for the CSP ('self' when same-origin). */
  assetOrigin?: string;
  /** Extra CSS appended last (viewer styles: selection outlines, forced hover…). */
  css?: string;
}

const EXEC_TAGS = /<(script|noscript|object|embed|applet|base)\b[^>]*>[\s\S]*?<\/\1\s*>|<(script|object|embed|applet|base|meta\s+http-equiv\s*=\s*"?refresh)\b[^>]*\/?>/gi;
const EVENT_ATTRS = /\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const JS_URLS = /\s(href|src|action|formaction|xlink:href)\s*=\s*"\s*javascript:[^"]*"/gi;

/** A start tag, with quoted attribute values that may contain ">". */
const START_TAG = /<[a-zA-Z][^\s>/]*(?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*\s*\/?>/g;

/** Strip executable content (the extension already does; this guards what the server stores). */
export function sanitize(html: string): string {
  return mapHtml(html, (h) => h.replace(EXEC_TAGS, "").replace(START_TAG, (tag) => tag.replace(EVENT_ATTRS, "").replace(JS_URLS, "")));
}

/** `:defined` can never match in a script-free document: treat every element as defined. */
export function defineAll(html: string): string {
  return html.replace(/:not\(\s*:defined\s*\)/g, ":not(*)").replace(/:defined\b/g, ":is(*)");
}

/** Every document (the main one and each srcdoc frame: mapHtml visits each) gets OP_CSS at the end of its head. */
function withDocCss(h: string): string {
  const css = `<style data-cf-viewer>${OP_CSS}</style>`;
  return /<\/head>/i.test(h) ? h.replace(/<\/head>/i, `${css}</head>`) : h + css;
}

export function cspFor(assetOrigin = "'self'"): string {
  const src = `${assetOrigin} data: blob:`;
  return [
    "default-src 'none'",
    `style-src 'unsafe-inline' ${assetOrigin}`,
    `img-src ${src}`,
    `font-src ${src}`,
    `media-src ${src}`,
    "frame-src 'self' about: data:",
    "script-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}

const A = OP_ATTRS;
/**
 * How the attributes the editor's ops write (OP_ATTRS) look. Added to every rendered capture, after the page's
 * own sheets, inside every frame and shadow root too (each gets its own copy, since styles don't cross them).
 */
export const OP_CSS = [
  // No scrollbars: they take up room on some computers and none on others (or in a saved image), so lines would
  // wrap differently. Everything still scrolls.
  "*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}",
  `[${A.hidden}]{display:none!important}`,
  ...Array.from({ length: 30 }, (_, i) => `[${A.blur}="${i + 1}"]{filter:blur(${i + 1}px)!important}`),
  // Overlay drilling: clicks pass through the overlay to what's behind. On the page's root it restores clicks.
  `[${A.overlay}]:not(html):not(body),[${A.overlay}]:not(html):not(body) *{pointer-events:none!important}`,
  `html[${A.overlay}] *,body[${A.overlay}] *{pointer-events:auto!important}`,
  `[${A.scrollX}$=";lock"]{overflow-x:hidden!important}`,
  `[${A.scrollY}$=";lock"]{overflow-y:hidden!important}`,
  `[${A.embed}]{display:block;position:relative;width:100%;max-width:100%;aspect-ratio:16/9;background:#111 center/64px no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='30' fill='%23fff' fill-opacity='.9'/%3E%3Cpath d='M26 20l18 12-18 12z' fill='%23111'/%3E%3C/svg%3E");border-radius:8px}`,
].join("\n");

/** Put OP_CSS into every shadow root template and srcdoc frame of a stored capture (the main document gets it in <head>). */
function withOpCss(html: string): string {
  const css = `<style data-cf-viewer>${OP_CSS}</style>`;
  return html.replace(/<template shadowrootmode="(open|closed)"([^>]*)>/g, (m) => m + css);
}

export function renderCapture(stored: string, opts: RenderOptions): string {
  let html = sanitize(stored);
  html = mapHtml(html, (h) => withDocCss(withOpCss(defineAll(h))).replace(/cf-asset:([0-9a-f]{64})/g, (_m, sha: string) => opts.assetUrl(sha)));
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" data-cf-render content="${cspFor(opts.assetOrigin)}">`;
  const tail = opts.css ? `<style data-cf-viewer>${opts.css}</style>` : "";
  // Our meta tags first in <head>, viewer CSS last (after the page's own sheets).
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (m) => m + head);
  else html = html.replace(/<html\b[^>]*>/i, (m) => `${m}<head>${head}</head>`);
  if (tail) html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, tail + "</head>") : html + tail;
  return html;
}
