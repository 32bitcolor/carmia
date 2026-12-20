/**
 * Turn a stored capture into the document a viewer shows (the studio's editor and the course
 * player), safely:
 *
 * - `cf-asset:<sha>` references become real asset URLs.
 * - Anything executable that got in anyway is removed again (defense in depth: viewers also load
 *   captures in an iframe sandboxed without allow-scripts, under a CSP with no script source).
 * - `:defined` selectors are made to match, since no custom element is ever defined without scripts
 *   (otherwise the common `x-el:not(:defined) { display: none }` hides whole apps).
 * - A CSP <meta> limits every load to Carmia's own assets: nothing leaks to, or loads from, elsewhere.
 *
 * Viewers handle clicks themselves (preventDefault on the document): links keep their href for
 * styling but never navigate.
 */
import { mapHtml } from "./assets";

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

export function renderCapture(stored: string, opts: RenderOptions): string {
  let html = sanitize(stored);
  html = mapHtml(html, (h) => defineAll(h).replace(/cf-asset:([0-9a-f]{64})/g, (_m, sha: string) => opts.assetUrl(sha)));
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${cspFor(opts.assetOrigin)}">`;
  const tail = opts.css ? `<style data-cf-viewer>${opts.css}</style>` : "";
  // Our meta tags first in <head>, viewer CSS last (after the page's own sheets).
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (m) => m + head);
  else html = html.replace(/<html\b[^>]*>/i, (m) => `${m}<head>${head}</head>`);
  if (tail) html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, tail + "</head>") : html + tail;
  return html;
}
