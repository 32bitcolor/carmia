/**
 * Capture edit operations (contract, Phase 1C). Every edit is a typed op on a `data-cf` id.
 * A version's HTML = the base capture's HTML with every op since the base applied in order.
 *
 * This file is the CONTRACT shared by the editor engine (applyOps, server, MCP) and the editor UI.
 * Change it only by agreement: add new op kinds rather than changing existing ones.
 *
 * Conventions:
 * - `id` is the target's data-cf value. Text nodes have no data-cf: a TEXT op targets the element
 *   whose own text is replaced (its text children are replaced by one text node; element children
 *   are kept in place for "text" mode, replaced entirely for "html" mode via HTML op).
 * - Ops never contain script: HTML is sanitized (render.ts `sanitize`) when applied.
 * - Ops whose id no longer resolves are skipped, not fatal; applyOps reports them.
 * - Ops are idempotent where possible (applying the same op twice = once).
 */

export type CaptureOp =
  /** Replace an element's text. On input/textarea: the value (or the placeholder when `field: "placeholder"`). */
  | { op: "TEXT"; id: string; text: string; field?: "value" | "placeholder" }
  /** Replace an element's inner HTML (sanitized; new descendants get fresh data-cf ids). */
  | { op: "HTML"; id: string; html: string }
  /** Set (value) or remove (value null) inline CSS properties. Property names are CSS names, e.g. "background-color", "--brand". */
  | { op: "STYLE"; id: string; set: { property: string; value: string | null }[] }
  /** Set or remove (null) attributes. Never on*, never javascript: URLs, never data-cf. */
  | { op: "ATTR"; id: string; set: { name: string; value: string | null }[] }
  /** Hide (display:none via data-cf-hidden) or show again. Appearance only: content stays. */
  | { op: "HIDE"; id: string; hidden: boolean }
  /** CSS blur in px (0 removes). Appearance only: content stays. */
  | { op: "BLUR"; id: string; px: number }
  /** Replace every text character (and input values, alt/title/aria-label) in the subtree with same-width placeholder glyphs. Removes the data for good. */
  | { op: "REDACT"; id: string }
  /** Remove the element and its subtree for good. */
  | { op: "DELETE"; id: string }
  /** Copy the element (fresh data-cf ids in the copy) and insert it right after itself. `newId` is the copy's root id, chosen by the caller (`${id}-d${n}`). */
  | { op: "DUPLICATE"; id: string; newId: string }
  /** Point an <img> (or <image>/<source>) at an uploaded capture asset; clears srcset. */
  | { op: "IMAGE"; id: string; sha256: string; mime: string }
  /** Background image (asset) and its layout, or remove (sha256 null). */
  | { op: "BACKGROUND"; id: string; sha256: string | null; position?: string; size?: string; repeat?: string }
  /** Insert sanitized markup next to or inside the target. New elements get fresh data-cf ids. */
  | { op: "INSERT"; id: string; position: "before" | "after" | "prepend" | "append"; html: string }
  /** Video embed (YouTube, Vimeo, Loom, Wistia, Vidyard) inserted next to or inside the target. */
  | { op: "EMBED"; id: string; position: "before" | "after" | "prepend" | "append"; url: string }
  /** Find & replace across the whole capture. text: visible text + input values + alt/title/aria-label/placeholder. image: every element painting asset `find` (sha256) now paints `replace` (sha256). color: every inline/stylesheet color equal to `find` (normalized hex) becomes `replace`. */
  | { op: "FIND_REPLACE"; kind: "text" | "image" | "color"; find: string; replace: string; matchCase?: boolean; wholeWord?: boolean }
  /** Keep a date current: the date inside the element's text is recomputed at view time from the viewer's day plus an offset. `format` is a Day.js pattern. */
  | { op: "UP_TO_DATE"; id: string; dateText: string; format: string; offset?: { unit: "hour" | "day" | "week" | "month" | "year"; count: number; direction: "past" | "future" }; rangeStartText?: string; rangeStartFormat?: string }
  /** Show the element (and its ancestors) in their :hover state. Needs a capture taken with the hover rewrite (data-cf-hover selectors). on:false removes. */
  | { op: "FORCE_HOVER"; id: string; on: boolean }
  /** Scroll settings for one scrollable element (or the root): start offset in px and/or lock. */
  | { op: "SCROLL"; id: string; axis: "x" | "y"; offset?: number; lock?: boolean }
  /** Let clicks pass through a blocking overlay (pointer-events:none) and make what's behind selectable; on:false undoes. */
  | { op: "OVERLAY"; id: string; on: boolean }
  /** Pin a floating element (dropdown, popover) to another element so it moves with it. null target removes. */
  | { op: "TETHER"; id: string; to: string | null; dx?: number; dy?: number }
  /** Scroll two elements together. null removes. */
  | { op: "SCROLL_SYNC"; id: string; with: string | null }
  /** Typewriter animation of the element's text when shown; delay in s (0–60). null removes. */
  | { op: "ANIMATE_TEXT"; id: string; delay: number | null };

export type CaptureOpKind = CaptureOp["op"];

/** Result of applying ops to a capture's HTML. */
export interface ApplyResult {
  html: string;
  /** Indexes (into the ops array) of ops skipped because their id didn't resolve or they were invalid. */
  skipped: number[];
}

/**
 * Attributes the engine writes into the stored HTML; the renderer (render.ts) styles them.
 * Viewers/players must not strip them.
 */
export const OP_ATTRS = {
  hidden: "data-cf-hidden",
  blur: "data-cf-blur", // value: px
  hover: "data-cf-hover", // forced hover on this element (the capture's :hover rules also match [data-cf-hover])
  overlay: "data-cf-passthrough",
  scrollX: "data-cf-scroll-x", // "offset" or "offset;lock"
  scrollY: "data-cf-scroll-y",
  tether: "data-cf-tether", // "toId;dx;dy"
  scrollSync: "data-cf-scroll-sync", // other id
  animate: "data-cf-type", // delay seconds
  upToDate: "data-cf-date", // JSON DateSpec (dates.ts) on a wrapping <span>: { format, offset? }, or a range start { format, of: endSpanId, minus: ms }
  redacted: "data-cf-redacted", // set by REDACT on its target (the text below it was rewritten)
  embed: "data-cf-embed", // EMBED placeholder: the provider's embed URL (the player overlays the real player)
} as const;

/** Edit history the editor keeps per capture (draft). */
export interface CaptureDraft {
  captureId: string;
  /** The saved version the draft builds on. */
  baseVersion: number;
  /** Ops applied on top of baseVersion, in order (the undo stack is the editor's; this is what's saved). */
  ops: CaptureOp[];
  updatedAt: string;
}
