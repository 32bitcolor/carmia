/**
 * Zip files are untrusted: check what's inside before unpacking (zip bombs, absurd entry counts), and split
 * a "bundle" (a zip of several course files, e.g. a folder of Rise exports zipped together) into its files.
 * Entry names are never used as disk paths, only as keys, but they're normalized anyway (no "..", no
 * absolute paths) so a hostile name can't masquerade as another file.
 */
import { strFromU8, unzipSync, zipSync } from "fflate";

export interface ZipEntry {
  name: string;
  /** Compressed bytes. */
  size: number;
  /** Bytes once unpacked (as the zip declares it; fflate never writes past it). */
  originalSize: number;
}

export const ZIP_LIMITS = {
  /** Files in one zip. A large Rise export has a few thousand. */
  entries: 20_000,
  /** Everything unpacked together. */
  totalBytes: 1536 * 1024 * 1024,
  /** One unpacked file. */
  entryBytes: 400 * 1024 * 1024,
  /** Unpacked ÷ packed, for entries over 1 MB unpacked: text compresses ~10×, a bomb ~1000×. */
  ratio: 200,
} as const;

/** The entries in a zip, without unpacking anything. Throws a reader-friendly error if it isn't a zip. */
export function listZip(data: Uint8Array): ZipEntry[] {
  const out: ZipEntry[] = [];
  try {
    unzipSync(data, {
      filter: (f) => {
        out.push({ name: f.name, size: f.size, originalSize: f.originalSize });
        if (out.length > ZIP_LIMITS.entries) throw new RangeError("ENTRIES");
        return false;
      },
    });
  } catch (e) {
    if (e instanceof RangeError && e.message === "ENTRIES") throw new Error(`That zip has more than ${ZIP_LIMITS.entries.toLocaleString("en-US")} files in it, which is more than any course export. It wasn't opened.`);
    throw new Error("That zip file couldn't be opened. It may be damaged or only partly downloaded.");
  }
  return out;
}

/** Refuse zips that would unpack to something enormous (a zip bomb). */
export function checkZip(entries: ZipEntry[]): void {
  let total = 0;
  for (const e of entries) {
    total += e.originalSize;
    if (e.originalSize > 1024 * 1024 && e.originalSize / Math.max(1, e.size) > ZIP_LIMITS.ratio) throw new Error("That zip unpacks to far more than its size (it looks like a zip bomb), so it wasn't opened.");
  }
  if (total > ZIP_LIMITS.totalBytes) throw new Error(`That zip unpacks to more than ${Math.round(ZIP_LIMITS.totalBytes / 1024 / 1024 / 1024 * 10) / 10} GB, which is more than Carmia imports at once. Split it into smaller zips.`);
}

/** A safe key for an entry name: forward slashes, no leading slash, no "." or ".." segments, no control characters. */
export function safeEntryName(name: string): string {
  return name
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s && s !== "." && s !== "..")
    .join("/")
    .replace(/[\u0000-\u001f]/g, "");
}

/** Junk that zips and folders pick up: macOS resource forks, Finder and Windows metadata. */
export const isJunk = (name: string) => /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)(\/|$)/i.test(name) || /(^|\/)\.[^/]+$/.test(name);

/** Unpack a checked zip (entries over the per-file limit are left out and listed). */
export function unpackZip(data: Uint8Array): { files: Record<string, Uint8Array>; tooBig: string[] } {
  const entries = listZip(data);
  checkZip(entries);
  const tooBig: string[] = [];
  const raw = unzipSync(data, {
    filter: (f) => {
      if (f.name.endsWith("/")) return false;
      if (f.originalSize > ZIP_LIMITS.entryBytes) {
        tooBig.push(f.name);
        return false;
      }
      return true;
    },
  });
  const files: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(raw)) {
    const s = safeEntryName(k);
    if (s && !(s in files)) files[s] = v;
  }
  return { files, tooBig };
}

/* ------------------------------------------------------------ bundles: a zip of several courses */

const RISE_DATA = /deserialize\(\s*"|courseData\s*=\s*"|__resolveJsonp\(\s*"course:|__jsonp\(\s*"runtime-data\.js"/;
/** Files a bundle can carry as courses of their own. */
const COURSE_FILE = /\.(zip|docx|pptx|pdf|md|markdown|html?)$/i;
const DOC_FILE = /\.(md|markdown|html?)$/i;

export interface BundleFile {
  name: string;
  data: Uint8Array;
}

export interface Bundle {
  files: BundleFile[];
  /** Entries that aren't course files (and aren't pictures belonging to one), so they weren't imported. */
  ignored: string[];
  /** Entries too large to unpack. */
  tooBig: string[];
}

/**
 * From the names alone (nothing unpacked): could this zip hold several courses? True when it has course
 * files (zip, Word, PowerPoint, PDF) outside any folder with an index.html, or index.html in several folders.
 * Saves unpacking a big single Rise export twice.
 */
export function mightBeBundle(entries: ZipEntry[]): boolean {
  const names = entries.map((e) => safeEntryName(e.name)).filter((n) => n && !isJunk(n));
  const pages = [...new Set(names.filter((n) => /(^|\/)index\.html$/i.test(n)).map((n) => n.replace(/(scormcontent\/)?index\.html$/i, "")))];
  const outer = pages.filter((d) => !pages.some((o) => o !== d && d.startsWith(o)));
  if (outer.length > 1) return true;
  return names.some((n) => /\.(zip|docx|pptx|pdf)$/i.test(n) && !outer.some((d) => n.startsWith(d)));
}

/** Rise export folders in an unpacked zip: directories whose index.html (or runtime data) holds a Rise course. */
function riseDirs(files: Record<string, Uint8Array>): string[] {
  const dirs = new Set<string>();
  for (const f of Object.keys(files)) {
    const m = /^(.*?)(?:scormcontent\/)?(?:index\.html|lib\/runtime-data\.js)$/.exec(f);
    if (!m) continue;
    if (RISE_DATA.test(strFromU8(files[f]!.subarray(0, 4_000_000)))) dirs.add(f.replace(/(scormcontent\/)?(index\.html|lib\/runtime-data\.js)$/, ""));
  }
  // An export's SCORM wrapper has scormcontent/ inside: keep the outermost folder.
  return [...dirs].filter((d) => ![...dirs].some((o) => o !== d && d.startsWith(o))).sort();
}

/**
 * Is this zip a bundle of several courses (Rise export zips, Word, PowerPoint, PDF files, or unzipped
 * Rise export folders) rather than one course? Returns its files, or null for a single course
 * (a Rise export, or a Markdown/HTML document with its pictures).
 */
export function splitBundle(data: Uint8Array): Bundle | null {
  if (!mightBeBundle(listZip(data))) return null;
  const { files, tooBig } = unpackZip(data);
  const names = Object.keys(files).filter((n) => !isJunk(n));
  const rise = riseDirs(files);
  // A single Rise export (zipped with or without a top folder) is one course.
  if (rise.length === 1 && !names.some((n) => !n.startsWith(rise[0]!) && /\.(zip|docx|pptx|pdf)$/i.test(n))) return null;
  const nested = names.filter((n) => /\.(zip|docx|pptx|pdf)$/i.test(n) && !rise.some((d) => n.startsWith(d)));
  if (!rise.length && !nested.length) return null; // a Markdown/HTML document (e.g. a Notion export)
  const out: BundleFile[] = [];
  const used = new Set<string>();
  for (const d of rise) {
    const sub: Record<string, Uint8Array> = {};
    for (const n of names) if (n.startsWith(d)) (sub[n.slice(d.length)] = files[n]!), used.add(n);
    const label = d.replace(/\/$/, "").split("/").pop() || "Rise course";
    out.push({ name: `${label}.zip`, data: zipSync(sub, { level: 0 }) });
  }
  for (const n of nested) {
    out.push({ name: n.split("/").pop()!, data: files[n]! });
    used.add(n);
  }
  // Markdown and HTML documents come with the pictures in their folder.
  const docs = names.filter((n) => DOC_FILE.test(n) && !used.has(n));
  for (const n of docs) {
    const dir = n.replace(/[^/]*$/, "");
    const sub: Record<string, Uint8Array> = { [n.slice(dir.length)]: files[n]! };
    used.add(n);
    for (const o of names) if (o !== n && o.startsWith(dir) && !COURSE_FILE.test(o)) (sub[o.slice(dir.length)] = files[o]!), used.add(o);
    out.push({ name: `${n.split("/").pop()!.replace(/\.[^.]+$/, "")}.zip`, data: zipSync(sub, { level: 0 }) });
  }
  return { files: out, ignored: names.filter((n) => !used.has(n)), tooBig };
}
