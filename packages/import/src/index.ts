/**
 * @carmia/import: turn documents and other authoring tools' exports into
 * Carmia courses. Markdown, HTML, Word (.docx), PowerPoint (.pptx), PDF,
 * and Rise 360 exports (.zip or index.html). Every importer returns the course,
 * a report of what didn't convert, and the images it found (referenced as
 * `media:<key>`), which the caller stores in its asset library.
 */
import { strFromU8, unzipSync } from "fflate";
import { docxToCourse } from "./docx.ts";
import { htmlToCourse } from "./html.ts";
import { markdownToCourse } from "./markdown.ts";
import { pdfToCourse } from "./pdf.ts";
import { pptxToCourse } from "./pptx.ts";
import { convertRise, extractRiseData } from "./rise.ts";
import { checkZip, listZip, unpackZip } from "./zip.ts";
import { mimeOf, Report, type ImportFormat, type ImportMedia, type ImportResult } from "./types.ts";

export { htmlToCourse } from "./html.ts";
export { markdownToCourse } from "./markdown.ts";
export { docxToCourse } from "./docx.ts";
export { pptxToCourse } from "./pptx.ts";
export { pdfToCourse } from "./pdf.ts";
export { cleanHtml, convertRise, extractRiseData, type RiseData } from "./rise.ts";
export * from "./types.ts";
export { checkZip, isJunk, listZip, mightBeBundle, safeEntryName, splitBundle, unpackZip, ZIP_LIMITS, type Bundle, type BundleFile, type ZipEntry } from "./zip.ts";

export interface ImportFileOptions {
  /** PowerPoint: include speaker notes. */
  notes?: boolean;
  /** PowerPoint: import as a Training Deck (one slide per slide, speaker notes as notes). */
  deck?: boolean;
}

/** File extensions the importer accepts (for file pickers). */
export const IMPORT_EXTENSIONS = [".md", ".markdown", ".txt", ".html", ".htm", ".docx", ".pptx", ".pdf", ".zip"] as const;

const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
const starts = (d: Uint8Array, ...bytes: number[]) => bytes.every((b, i) => d[i] === b);
const RISE = /deserialize\(\s*"|courseData\s*=\s*"|__resolveJsonp\(\s*"course:|__jsonp\(\s*"runtime-data\.js"/;
/** Files in a Rise export that can hold the course data. */
const RISE_FILE = /(^|\/)(index\.html|runtime-data\.js|locales\/[^/]+\.js)$/;

/** Sniff the format from the name and the first bytes. */
export function detectFormat(name: string, data: Uint8Array): ImportFormat | "zip" | null {
  const e = ext(name);
  if (starts(data, 0x25, 0x50, 0x44, 0x46)) return "pdf"; // %PDF
  if (starts(data, 0x50, 0x4b)) {
    if (e === "docx") return "docx";
    if (e === "pptx") return "pptx";
    try {
      const names = Object.keys(unzipSync(data, { filter: (f) => f.name === "[Content_Types].xml" || f.name === "word/document.xml" || f.name === "ppt/presentation.xml" }));
      if (names.includes("word/document.xml")) return "docx";
      if (names.includes("ppt/presentation.xml")) return "pptx";
    } catch {
      return null;
    }
    return "zip";
  }
  if (["md", "markdown", "txt"].includes(e)) return "markdown";
  if (["html", "htm"].includes(e)) {
    const head = strFromU8(data.subarray(0, Math.min(data.length, 4_000_000)));
    return RISE.test(head) ? "rise" : "html";
  }
  if (["doc", "ppt", "key", "pages", "odt", "odp"].includes(e)) return null;
  // Unknown extension but text: treat as Markdown.
  return data.subarray(0, 2000).every((b) => b === 9 || b === 10 || b === 13 || b >= 32) ? "markdown" : null;
}

/** Move `data:image/…` sources into the media map so they're stored as assets, not inlined. */
function lift(result: ImportResult): ImportResult {
  let n = 0;
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.src === "string" && o.src.startsWith("data:image/")) {
        const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(o.src);
        if (m) {
          const key = `inline-${++n}`;
          const bin = typeof Buffer !== "undefined" ? new Uint8Array(Buffer.from(m[2]!, "base64")) : Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0));
          result.media.set(key, { data: bin, type: m[1]!, name: `image-${n}.${m[1]!.split("/")[1]!.replace(/\+.*/, "")}` });
          return { ...Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)])), src: `media:${key}` };
        }
      }
      return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return { ...result, course: walk(result.course) as ImportResult["course"] };
}

/** A Rise export: index.html (or a locale file) plus its assets/ folder. */
function riseFromFiles(files: Record<string, Uint8Array>): ImportResult {
  const candidates = Object.keys(files)
    .filter((f) => RISE_FILE.test(f) && !f.includes("__MACOSX"))
    .sort((a, b) => a.split("/").length - b.split("/").length);
  let data: ReturnType<typeof extractRiseData> | null = null;
  let dir = "";
  for (const f of candidates) {
    const src = strFromU8(files[f]!);
    if (!RISE.test(src)) continue;
    data = extractRiseData(src);
    dir = f.replace(/(locales\/)?[^/]+$/, "");
    break;
  }
  if (!data) throw new Error("No Rise course found in the zip. Export the course from Rise 360 as Web, SCORM or xAPI and upload that zip.");
  return riseResult(data, (file) => files[`${dir}assets/${file}`] ?? files[`${dir}${file}`] ?? null);
}

function riseResult(data: ReturnType<typeof extractRiseData>, asset: (file: string) => Uint8Array | null): ImportResult {
  const { course, report } = convertRise(data, { assetBase: "riseasset:" });
  const r = new Report();
  r.converted = report.converted;
  for (const s of report.skipped) for (let i = 0; i < s.count; i++) r.skip(s.kind, s.reason);
  for (const n of report.notes ?? []) r.note(n);
  const media = new Map<string, ImportMedia>();
  let missing = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string" && v.startsWith("riseasset:")) {
      const file = decodeURIComponent(v.slice("riseasset:".length));
      const bytes = asset(file);
      if (!bytes) {
        missing++;
        return v;
      }
      const key = `rise-${file.replace(/[^\w.-]+/g, "_")}`;
      media.set(key, { data: bytes, type: mimeOf(file), name: file.split("/").pop()! });
      return `media:${key}`;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const out = walk(course) as ImportResult["course"];
  // Fonts, the author's photo and the lesson header picture are extras: drop any whose file is missing.
  const gone = (v?: { src?: string }) => !!v?.src?.startsWith("riseasset:");
  const fontsBefore = out.theme?.fonts?.length ?? 0;
  if (out.theme?.fonts) out.theme.fonts = out.theme.fonts.filter((f) => !gone(f));
  const extras = fontsBefore - (out.theme?.fonts?.length ?? 0) + (gone(out.author?.avatar) ? 1 : 0) + (gone(out.lessonHeader?.image) ? 1 : 0);
  if (out.author?.avatar && gone(out.author.avatar)) delete out.author.avatar;
  if (out.lessonHeader?.image && gone(out.lessonHeader.image)) (delete out.lessonHeader.image, (out.lessonHeader.surface = "page"));
  missing -= extras;
  // Images whose files weren't in the upload would be broken: drop them.
  let dropped = 0;
  if (missing) {
    for (const l of out.lessons) {
      const before = l.blocks?.length ?? 0;
      l.blocks = (l.blocks ?? []).filter((b) => !JSON.stringify(b).includes('"riseasset:'));
      dropped += before - l.blocks.length;
    }
    if (out.cover?.image?.src.startsWith("riseasset:")) delete out.cover.image;
    r.converted -= dropped;
    r.note(`${missing} picture${missing === 1 ? " wasn't" : "s weren't"} in the upload${dropped ? `; ${dropped} block${dropped === 1 ? "" : "s"} that needed ${missing === 1 ? "it" : "them"} ${dropped === 1 ? "was" : "were"} left out` : ""}. Upload the whole export zip to bring pictures along.`);
  }
  r.note("Rise doesn't export alt text for pictures. Add it in the editor (the Check panel lists them).");
  return { course: out, report: r.done("rise"), media };
}

/** A zip that isn't a Rise export: a Markdown or HTML file with its images (e.g. a Notion or Obsidian export). */
function documentFromZip(files: Record<string, Uint8Array>, name: string): ImportResult {
  const docs = Object.keys(files).filter((f) => /\.(md|markdown|html?)$/i.test(f) && !f.includes("__MACOSX")).sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length);
  const main = docs[0];
  if (!main) throw new Error("The zip has no Rise course, Markdown or HTML file in it.");
  const dir = main.replace(/[^/]+$/, "");
  const media = new Map<string, ImportMedia>();
  const resolveImage = (p: string) => {
    const path = (dir + p.replace(/^\.\//, "")).split("/").reduce<string[]>((acc, s) => (s === ".." ? acc.slice(0, -1) : [...acc, s]), []).join("/");
    const bytes = files[path] ?? files[decodeURIComponent(path)];
    if (!bytes) return null;
    const key = `zip-${path.replace(/[^\w.-]+/g, "_")}`;
    media.set(key, { data: bytes, type: mimeOf(path), name: path.split("/").pop()! });
    return `media:${key}`;
  };
  if (/\.html?$/i.test(main)) {
    const html = strFromU8(files[main]!).replace(/(<img\b[^>]*\bsrc=")([^"]+)"/gi, (m, pre: string, src: string) => (/^(https?:|data:)/i.test(src) ? m : `${pre}${resolveImage(decodeURI(src)) ?? src}"`));
    const { course, report } = htmlToCourse(html, { fileName: main.split("/").pop() ?? name });
    if (docs.length > 1) report.note(`The zip has ${docs.length} documents; imported ${main}.`);
    return { course, report: report.done("html"), media };
  }
  const res = markdownToCourse(strFromU8(files[main]!), { fileName: main.split("/").pop() ?? name, resolveImage });
  if (docs.length > 1) res.report.notes.push(`The zip has ${docs.length} documents; imported ${main}.`);
  return { ...res, media };
}

/** Import any supported file. Throws an Error with a reader-friendly message if it can't. */
export async function importFile(name: string, data: Uint8Array, opts: ImportFileOptions = {}): Promise<ImportResult> {
  // Word, PowerPoint and zips are zip files: refuse zip bombs before anything unpacks them.
  if (starts(data, 0x50, 0x4b)) checkZip(listZip(data));
  const format = detectFormat(name, data);
  const fileName = name.split(/[\\/]/).pop() ?? name;
  let result: ImportResult;
  switch (format) {
    case "markdown":
      result = markdownToCourse(strFromU8(data), { fileName });
      break;
    case "html": {
      const { course, report } = htmlToCourse(strFromU8(data), { fileName });
      result = { course, report: report.done("html"), media: new Map() };
      break;
    }
    case "rise":
      result = riseResult(extractRiseData(strFromU8(data)), () => null);
      break;
    case "docx":
      result = await docxToCourse(data, { fileName });
      break;
    case "pptx":
      result = pptxToCourse(data, { fileName, notes: opts.notes, deck: opts.deck });
      break;
    case "pdf":
      result = await pdfToCourse(data, { fileName });
      break;
    case "zip": {
      // Untrusted: checked for zip bombs first; entries too large to unpack are reported, not silently dropped.
      const { files, tooBig } = unpackZip(data);
      const names = Object.keys(files);
      const hasRise = names.some((f) => RISE_FILE.test(f) && RISE.test(strFromU8(files[f]!.subarray(0, 4_000_000))));
      if (!hasRise && names.some((f) => /(^|\/)(imsmanifest\.xml|tincan\.xml|cmi5\.xml)$/.test(f)))
        throw new Error("This is a SCORM, xAPI or cmi5 package, but not one Carmia can read. Rise 360 exports are supported (Web, SCORM or xAPI); packages from other tools can't be converted back into editable courses.");
      result = hasRise ? riseFromFiles(files) : documentFromZip(files, fileName);
      if (tooBig.length) result.report.notes.push(`${tooBig.length === 1 ? "A file" : `${tooBig.length} files`} in the zip ${tooBig.length === 1 ? "was" : "were"} too large to unpack (over 400 MB) and left out: ${tooBig.slice(0, 5).map((n) => n.split("/").pop()).join(", ")}${tooBig.length > 5 ? "…" : ""}.`);
      break;
    }
    default:
      throw new Error(
        /\.(doc|ppt)$/i.test(name)
          ? "Old Word and PowerPoint files (.doc, .ppt) aren't supported. Save the file as .docx or .pptx and import that."
          : "That file type isn't supported. Import Markdown, HTML, Word (.docx), PowerPoint (.pptx), PDF, or a Rise 360 export (.zip).",
      );
  }
  return lift(result);
}
