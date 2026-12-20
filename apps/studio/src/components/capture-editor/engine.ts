/**
 * The editor's door to the capture engine (`@carmia/capture`, docs/capture/EDITOR-CONTRACT.md).
 *
 * The editor applies ops to the live, same-origin iframe document for preview; the server applies the
 * same ops to make versions, and both give identical results (ids included).
 */
import { applyOpsToDocument, type CaptureOp } from "@carmia/capture";

export type { CaptureOp } from "@carmia/capture";

/** Where an uploaded capture asset is served (the editor's iframe CSP allows 'self'). */
export const assetUrl = (sha256: string) => `/api/captures/assets/${sha256}`;

/** Apply ops to the live preview document. Returns the indexes of skipped ops. */
export function applyOps(doc: Document, ops: CaptureOp[]): number[] {
  if (!ops.length) return [];
  return applyOpsToDocument(doc, ops, { assetUrl }).skipped;
}

export const isField = (el: Element): el is HTMLInputElement | HTMLTextAreaElement => el.tagName === "INPUT" || el.tagName === "TEXTAREA";

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function textPattern(find: string, opts: { matchCase?: boolean; wholeWord?: boolean }) {
  const body = escapeRe(find);
  return new RegExp(opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, opts.matchCase ? "gu" : "giu");
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? m[1]!.replace(/./g, (c) => c + c) : m[1]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
