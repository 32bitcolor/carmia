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
import { parseHtml, serialize, setHtmlParser } from "./dom";
import type { ApplyResult, CaptureOp } from "./ops";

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

export * from "./index";
