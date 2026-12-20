/**
 * The editor's edit history: the draft's ops (what's saved) plus a redo stack (the editor's own).
 * Pure, so it's unit-tested (history.test.ts).
 *
 * Coalescing: dragging a slider or a color picker makes many ops in a row. A new op that only changes the
 * same thing as the previous one (same kind, same element, same properties) within `COALESCE_MS` replaces
 * it, so one drag is one undo step.
 */
import type { CaptureOp } from "@carmia/capture";

export interface History {
  ops: CaptureOp[];
  redo: CaptureOp[];
  /** When the last op was pushed (for coalescing), and its coalescing key. */
  lastAt: number;
  lastKey: string | null;
}

export const COALESCE_MS = 1200;

export const emptyHistory = (ops: CaptureOp[] = []): History => ({ ops, redo: [], lastAt: 0, lastKey: null });

/** Ops that may merge with the one before them, and what they must share to merge. */
export function coalesceKey(op: CaptureOp): string | null {
  switch (op.op) {
    case "STYLE":
      return `STYLE|${op.id}|${op.set.map((s) => s.property).sort().join(",")}`;
    case "BLUR":
      return `BLUR|${op.id}`;
    case "TEXT":
      return `TEXT|${op.id}|${op.field ?? ""}`;
    case "BACKGROUND":
      return `BACKGROUND|${op.id}`;
    default:
      return null;
  }
}

export type Change = { kind: "append"; op: CaptureOp } | { kind: "replaceLast"; op: CaptureOp } | { kind: "rebuild" };

/** Push an op. Returns the new history and what the live document needs (apply one op, or rebuild). */
export function push(h: History, op: CaptureOp, now = Date.now(), coalesce = true): [History, Change] {
  const key = coalesceKey(op);
  if (coalesce && key && key === h.lastKey && now - h.lastAt < COALESCE_MS && h.ops.length) {
    // Replacing a STYLE/BLUR/TEXT/BACKGROUND op with a newer one of the same shape: applying the newer
    // one on top gives the same document as replacing, so the live document only needs the new op.
    return [{ ops: [...h.ops.slice(0, -1), op], redo: [], lastAt: now, lastKey: key }, { kind: "replaceLast", op }];
  }
  return [{ ops: [...h.ops, op], redo: [], lastAt: now, lastKey: key }, { kind: "append", op }];
}

export function undo(h: History): [History, Change] | null {
  const last = h.ops[h.ops.length - 1];
  if (!last) return null;
  return [{ ops: h.ops.slice(0, -1), redo: [...h.redo, last], lastAt: 0, lastKey: null }, { kind: "rebuild" }];
}

export function redo(h: History): [History, Change] | null {
  const next = h.redo[h.redo.length - 1];
  if (!next) return null;
  return [{ ops: [...h.ops, next], redo: h.redo.slice(0, -1), lastAt: 0, lastKey: null }, { kind: "append", op: next }];
}

/** A short, human description of an op ("Hid an element", "Changed text"), for toasts and the draft card. */
export function describeOp(op: CaptureOp): string {
  switch (op.op) {
    case "TEXT":
      return op.field === "placeholder" ? "Changed a placeholder" : "Changed text";
    case "HTML":
      return "Edited HTML";
    case "STYLE":
      return "Changed style";
    case "ATTR":
      return "Changed attributes";
    case "HIDE":
      return op.hidden ? "Hid an element" : "Showed an element";
    case "BLUR":
      return op.px ? `Blurred an element (${op.px}px)` : "Removed blur";
    case "REDACT":
      return "Redacted text";
    case "DELETE":
      return "Deleted an element";
    case "DUPLICATE":
      return "Duplicated an element";
    case "IMAGE":
      return "Replaced an image";
    case "BACKGROUND":
      return op.sha256 ? "Set a background" : "Removed a background";
    case "INSERT":
      return "Inserted content";
    case "EMBED":
      return "Embedded a video";
    case "FIND_REPLACE":
      return `Replaced ${op.kind === "text" ? `“${op.find}”` : op.kind === "color" ? `color ${op.find}` : "an image"} everywhere`;
    case "UP_TO_DATE":
      return "Kept a date up to date";
    case "FORCE_HOVER":
      return op.on ? "Forced hover" : "Removed forced hover";
    case "SCROLL":
      return "Changed scroll settings";
    case "OVERLAY":
      return op.on ? "Opened an overlay" : "Closed an overlay";
    case "TETHER":
      return op.to ? "Tethered an element" : "Removed a tether";
    case "SCROLL_SYNC":
      return op.with ? "Synced scrolling" : "Removed scroll sync";
    case "ANIMATE_TEXT":
      return op.delay === null ? "Removed text animation" : "Animated text";
  }
}
