import type { ImportReport } from "@carmia/import";

/**
 * Plain-language warnings for an imported file, from the converter's report. Nothing the converter
 * approximated or left out goes unmentioned: every skipped item and every note becomes a warning.
 * Shared by the bulk import queue (stored on the job) and the status panel (client).
 */

export type ImportWarningKind =
  /** Content with no Carmia equivalent that was left out. */
  | "unsupported"
  /** Pictures, video or other files the content needed that weren't there or couldn't be read. */
  | "missing-media"
  /** Converted, but not exactly as it was (a different block, trimmed, flattened). */
  | "changed"
  /** Another course already has this title. */
  | "duplicate"
  /** Worth a look, nothing lost (alt text, empty lessons). */
  | "check";

export interface ImportWarning {
  kind: ImportWarningKind;
  /** warning: something was lost or changed; info: worth checking, nothing lost. */
  level: "warning" | "info";
  text: string;
}

export const WARNING_LABEL: Record<ImportWarningKind, string> = {
  unsupported: "Not imported",
  "missing-media": "Missing media",
  changed: "Converted with changes",
  duplicate: "Duplicate title",
  check: "Worth checking",
};

const MISSING = /picture|image|media file|video|audio|wasn't in the upload|weren't in the upload|too large to unpack/i;
const CHANGED = /imported as|documents; imported|kept the first|first \d+|flattened|removed|treated as|became|instead|only the first|still load/i;
const CHECK = /alt text|is empty|speaker notes|Import again/i;

/** Classify one free-text note from the converter. */
export function classifyNote(note: string): ImportWarning {
  if (CHECK.test(note) && !/left out|weren't|wasn't|couldn't/i.test(note)) return { kind: "check", level: "info", text: note };
  if (MISSING.test(note) && /left out|wasn't|weren't|couldn't|aren't imported|missing|too large/i.test(note)) return { kind: "missing-media", level: "warning", text: note };
  if (CHANGED.test(note)) return { kind: "changed", level: "warning", text: note };
  return { kind: "check", level: "info", text: note };
}

/** One skipped group ("quiz question: hotspot" ×3, "No Carmia equivalent yet") as a sentence. */
export function skippedText(s: { kind: string; count: number; reason: string }): string {
  const what = s.kind.charAt(0).toUpperCase() + s.kind.slice(1);
  return `${what}${s.count > 1 ? ` (${s.count})` : ""}: ${s.reason.replace(/\.?$/, ".")}`;
}

/** Every warning for an import, most serious first. */
export function warningsFor(report: Pick<ImportReport, "skipped" | "notes">, extra: { duplicateOf?: { title: string } | null } = {}): ImportWarning[] {
  const out: ImportWarning[] = [];
  for (const s of report.skipped) {
    const missing = /not found|without a source|no file attached/i.test(`${s.kind} ${s.reason}`);
    out.push({ kind: missing ? "missing-media" : "unsupported", level: "warning", text: skippedText(s) });
  }
  for (const n of report.notes) out.push(classifyNote(n));
  if (extra.duplicateOf) out.push({ kind: "duplicate", level: "warning", text: `You already have a course called “${extra.duplicateOf.title}”. This one was imported as a separate course; rename one of them so they're easy to tell apart.` });
  const rank = (w: ImportWarning) => (w.level === "warning" ? 0 : 1);
  return out.map((w, i) => [w, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([w]) => w);
}

/** "2 warnings", "1 note" for a row's summary. */
export function warningSummary(ws: ImportWarning[]): string {
  const warn = ws.filter((w) => w.level === "warning").length;
  const info = ws.length - warn;
  return [warn && `${warn} warning${warn === 1 ? "" : "s"}`, info && `${info} note${info === 1 ? "" : "s"}`].filter(Boolean).join(", ");
}
