/**
 * The capture engine on the server (Node): strings in, strings out, on linkedom's DOM.
 *
 *   import { applyOps, outline, findMatches } from "@carmia/capture/server";
 *
 * Importing this module also makes the string-taking functions of the main entry (outline, findMatches)
 * work in Node, by registering linkedom as the HTML parser.
 */
import { DOMParser } from "linkedom";
import { applyOpsToDocument, type ApplyOptions } from "./apply";
import { freshenDates } from "./dates";
import { CaptureTree, parseHtml, serialize, setHtmlParser } from "./dom";
import { OP_ATTRS, type ApplyResult, type CaptureOp } from "./ops";

const parser = new DOMParser();
setHtmlParser((html) => {
  const doc = parser.parseFromString(html, "text/html") as unknown as Document;
  doc.normalize(); // linkedom splits text at character references ("a &amp; b" is three nodes)
  return doc;
});

/** A capture's HTML with ops applied, and which ops were skipped. */
export function applyOps(html: string, ops: CaptureOp[], opts: ApplyOptions = {}): ApplyResult {
  if (!ops.length) return { html, skipped: [] };
  const doc = parseHtml(html);
  const { skipped } = applyOpsToDocument(doc, ops, opts);
  return { html: serialize(doc), skipped };
}

/** Parse and serialize again (what a capture looks like after a no-op pass; for tests and diagnostics). */
export const roundTrip = (html: string) => serialize(parseHtml(html));

/**
 * What the player would do at view time, done ahead for a still image (a server-side snapshot): dates rewritten
 * for `now`, and SCROLL offsets returned as scroll positions (merge them after the capture's own).
 */
export function forSnapshot(html: string, now = new Date()): { html: string; scroll: { cf: string; x: number; y: number }[] } {
  const doc = parseHtml(html);
  const tree = new CaptureTree(doc);
  const els = tree.elements();
  const dated = freshenDates(els, now);
  const scroll: { cf: string; x: number; y: number }[] = [];
  for (const el of els) {
    const x = el.getAttribute(OP_ATTRS.scrollX), y = el.getAttribute(OP_ATTRS.scrollY);
    const cf = el.getAttribute("data-cf");
    if (cf && (x || y)) scroll.push({ cf, x: Number(x?.split(";")[0]) || 0, y: Number(y?.split(";")[0]) || 0 });
  }
  return { html: dated ? serialize(doc) : html, scroll };
}

export * from "./index";
