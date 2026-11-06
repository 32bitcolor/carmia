import type { CourseInput } from "@courseforge/schema";

/** A file carried along with an import (an image found in a document or package). */
export interface ImportMedia {
  data: Uint8Array;
  /** MIME type, e.g. image/png. */
  type: string;
  /** Original file name, for the asset library. */
  name: string;
}

export interface ImportReport {
  /** Which importer read the file. */
  format: ImportFormat;
  /** Blocks created. */
  converted: number;
  /** Content that had no CourseForge equivalent, grouped by kind. */
  skipped: { kind: string; count: number; reason: string }[];
  /** Other things the author should know (e.g. "images need alt text"). */
  notes: string[];
}

export type ImportFormat = "markdown" | "html" | "docx" | "pptx" | "pdf" | "rise";

export interface ImportResult {
  course: CourseInput;
  report: ImportReport;
  /**
   * Files referenced from the course as `media:<key>` (in image `src`s). The
   * caller stores them and rewrites the references.
   */
  media: Map<string, ImportMedia>;
}

/** Collects skipped content while converting. */
export class Report {
  converted = 0;
  private skips = new Map<string, { count: number; reason: string }>();
  notes = new Set<string>();
  skip(kind: string, reason: string) {
    const e = this.skips.get(kind) ?? { count: 0, reason };
    e.count++;
    this.skips.set(kind, e);
  }
  note(text: string) {
    this.notes.add(text);
  }
  done(format: ImportFormat): ImportReport {
    return { format, converted: this.converted, skipped: [...this.skips].map(([kind, v]) => ({ kind, ...v })), notes: [...this.notes] };
  }
}

/** Short random ids for imported lessons, blocks and items. */
export function makeIds(prefix = "i") {
  const run = Math.random().toString(36).slice(2, 7);
  let n = 0;
  return () => `${prefix}${run}${(n++).toString(36)}`;
}

/** A course title from a file name: "q3-sales_onboarding.docx" → "Q3 sales onboarding". */
export function titleFromFile(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return base ? base[0]!.toUpperCase() + base.slice(1) : "Imported course";
}

export const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  tif: "image/tiff",
  tiff: "image/tiff",
  avif: "image/avif",
  emf: "image/emf",
  wmf: "image/wmf",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  vtt: "text/vtt",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
};
export const mimeOf = (name: string) => MIME[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
