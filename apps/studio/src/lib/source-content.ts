import "server-only";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { SessionUser } from "./auth";
import { requireCourse } from "./access";
import { audit } from "./audit";
import { prisma } from "./db";

/**
 * Course source content: reference files the team and AI agents build
 * the course from — a policy, slides, a transcript. The original is kept privately (never under the public
 * /assets path) for collaborators to download, and its text is extracted on upload with the same importers
 * that turn documents into courses, so agents can read it with get_source_content.
 */

// turbopackIgnore: a runtime path; without it the build traces the whole repo into the image.
const SOURCE_DIR = process.env.SOURCE_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), "data", "sources");
export const SOURCE_MAX = 95 * 1024 * 1024; // the Cloudflare request cap, as for videos
const TEXT_MAX = 1_000_000; // characters kept per file
const PER_COURSE = 50;
const KEY = /^[a-f0-9]{24}\.[a-z0-9]{1,8}$/;
const file = (key: string) => join(/* turbopackIgnore: true */ SOURCE_DIR, key);

const ext = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "");
const stripTags = (html: string) =>
  html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|li|h[1-6]|tr|div|blockquote)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'");
const tidy = (s: string) => s.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Every bit of readable text in an imported course, lesson by lesson. */
function courseText(course: { title?: string; lessons?: { title?: string; blocks?: unknown[] }[] }) {
  const SKIP = new Set(["id", "src", "url", "href", "type", "variant", "style", "pos", "focal", "width", "height", "mime", "poster", "credit", "next", "characterId", "categoryId", "variableId", "op", "emotion", "icon", "color", "colors"]);
  const out: string[] = course.title ? [course.title] : [];
  const walk = (v: unknown, key = ""): void => {
    if (typeof v === "string") {
      if (!SKIP.has(key) && v.trim() && !/^(https?:|data:|riseasset:|#[0-9a-f]{3,8}$)/i.test(v)) out.push(tidy(stripTags(v)));
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!SKIP.has(k)) walk(x, k);
  };
  for (const l of course.lessons ?? []) {
    out.push(`\n# ${l.title ?? ""}`);
    walk(l.blocks ?? []);
  }
  return tidy(out.filter(Boolean).join("\n"));
}

/** Spreadsheet cells (.xlsx): the shared strings and inline values, sheet by sheet. */
async function xlsxText(data: Uint8Array) {
  const { unzipSync, strFromU8 } = await import("fflate");
  const z = unzipSync(data, { filter: (f) => f.name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) });
  const shared = [...strFromU8(z["xl/sharedStrings.xml"] ?? new Uint8Array()).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => stripTags(m[1]!));
  const sheets = Object.keys(z).filter((k) => k.includes("worksheets")).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  return sheets
    .map((k, i) => {
      const rows = [...strFromU8(z[k]!).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
        [...r[1]!.matchAll(/<c([^>]*)>(?:[\s\S]*?<v>([\s\S]*?)<\/v>|[\s\S]*?<is>([\s\S]*?)<\/is>)?[\s\S]*?<\/c>/g)]
          .map((c) => (/t="s"/.test(c[1]!) ? (shared[Number(c[2])] ?? "") : c[3] ? stripTags(c[3]) : (c[2] ?? "")))
          .join("\t"),
      );
      return `# Sheet ${i + 1}\n${rows.join("\n")}`;
    })
    .join("\n\n");
}

/** Plain text from a file, and a note when some or all of it can't be read. */
export async function extractText(name: string, data: Uint8Array): Promise<{ text: string; note?: string }> {
  const e = ext(name);
  const utf8 = () => new TextDecoder().decode(data);
  try {
    if (["txt", "md", "markdown", "csv", "tsv", "json", "xml", "rtf"].includes(e)) return { text: tidy(e === "rtf" ? utf8().replace(/\\[a-z]+-?\d* ?|[{}]/g, "") : utf8()) };
    if (e === "vtt" || e === "srt")
      // Transcripts: just the spoken lines (no cue numbers or timings).
      return { text: tidy(utf8().split(/\r?\n/).filter((l) => l.trim() && !/^(WEBVTT|NOTE\b|\d+$)/.test(l.trim()) && !/-->/.test(l)).map((l) => stripTags(l)).join("\n")) };
    if (e === "html" || e === "htm") return { text: tidy(stripTags(utf8())) };
    if (e === "xlsx") return { text: tidy(await xlsxText(data)) };
    if (["docx", "pptx", "pdf", "zip"].includes(e)) {
      const { importFile } = await import("@carmia/import");
      const r = await importFile(name, data, { notes: true });
      const text = courseText(r.course as never);
      return { text, ...(!text && { note: e === "pdf" ? "No text found: it may be a scanned PDF (pictures of pages)." : "No text found." }) };
    }
    if (["mp3", "m4a", "wav", "ogg", "aac", "mp4", "webm", "mov"].includes(e)) return { text: "", note: "Audio and video have no text to extract: add a transcript (.vtt, .srt or .txt) alongside it." };
    if (e === "story") return { text: "", note: "Storyline project files can't be read: publish the slides' text (or a Word translation export) and add that instead." };
    return { text: "", note: "This type of file has no text Carmia can read." };
  } catch (err) {
    return { text: "", note: `The text couldn't be read (${err instanceof Error ? err.message : "unknown error"}).` };
  }
}

function clip(text: string) {
  return text.length > TEXT_MAX ? { text: text.slice(0, TEXT_MAX), clipped: true } : { text, clipped: false };
}

async function canAdd(user: SessionUser, courseId: string) {
  if (user.role === "VIEWER") throw new Error("Viewers can't add source content.");
  await requireCourse(user, courseId, "edit");
  if ((await prisma.sourceFile.count({ where: { courseId } })) >= PER_COURSE) throw new Error(`A course can have up to ${PER_COURSE} source files. Remove one first.`);
}

/** Add an uploaded file (a temp path from receive()): keep it privately and extract its text. */
export async function addSourceFile(user: SessionUser, courseId: string, name: string, tmp: string) {
  try {
    await canAdd(user, courseId);
    const data = new Uint8Array(await readFile(tmp));
    const { text, note } = await extractText(name, data);
    const c = clip(text);
    const key = `${randomBytes(12).toString("hex")}.${ext(name) || "bin"}`;
    await mkdir(/* turbopackIgnore: true */ SOURCE_DIR, { recursive: true });
    // Temp uploads sit next to the assets, which may be another disk: copy when a rename can't (the temp file is
    // removed below either way).
    await rename(tmp, file(key)).catch(async (e: NodeJS.ErrnoException) => {
      if (e.code !== "EXDEV") throw e;
      await copyFile(tmp, file(key));
    });
    const row = await prisma.sourceFile.create({
      data: { courseId, name: name.slice(0, 200), size: data.byteLength, key, text: c.text, note: [note, c.clipped && `Only the first ${TEXT_MAX.toLocaleString("en")} characters were kept.`].filter(Boolean).join(" ") || null, createdById: user.id },
    });
    await audit(user, "source.added", { type: "course", id: courseId, label: row.name }, { size: row.size, chars: row.text.length });
    return summary(row);
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Add a file from a public https address (fetched like every untrusted URL), for AI assistants. */
export async function addSourceFromUrl(user: SessionUser, courseId: string, name: string, url: string) {
  await canAdd(user, courseId);
  const { safeFetch } = await import("./net");
  const r = await safeFetch(url, { maxBytes: SOURCE_MAX, timeoutMs: 60_000 });
  const { ASSET_DIR } = await import("./assets");
  await mkdir(ASSET_DIR, { recursive: true });
  const tmp = join(ASSET_DIR, `.upload-${Date.now()}-${randomBytes(6).toString("hex")}`);
  await writeFile(tmp, r.body);
  return addSourceFile(user, courseId, name.trim(), tmp);
}

/** Add text directly (an agent's notes, a pasted transcript). */
export async function addSourceText(user: SessionUser, courseId: string, name: string, text: string) {
  await canAdd(user, courseId);
  const c = clip(tidy(text));
  if (!c.text) throw new Error("Add some text.");
  const row = await prisma.sourceFile.create({ data: { courseId, name: name.trim().slice(0, 200) || "Notes", size: Buffer.byteLength(c.text), key: null, text: c.text, note: c.clipped ? `Only the first ${TEXT_MAX.toLocaleString("en")} characters were kept.` : null, createdById: user.id } });
  await audit(user, "source.added", { type: "course", id: courseId, label: row.name }, { size: row.size, chars: row.text.length });
  return summary(row);
}

type Row = { id: string; name: string; size: number; key: string | null; text: string; note: string | null; createdAt: Date; createdById: string };
const summary = (r: Row) => ({ id: r.id, name: r.name, size: r.size, chars: r.text.length, note: r.note, file: !!r.key, createdAt: r.createdAt, preview: r.text.slice(0, 280) });

export async function listSources(user: SessionUser, courseId: string) {
  await requireCourse(user, courseId, "view");
  const rows = await prisma.sourceFile.findMany({ where: { courseId }, orderBy: { createdAt: "asc" } });
  return rows.map(summary);
}

/** A file's text, a slice at a time (agents page through long documents with offset). */
export async function readSource(user: SessionUser, courseId: string, id: string, opts: { offset?: number; maxChars?: number } = {}) {
  await requireCourse(user, courseId, "view");
  const r = await prisma.sourceFile.findFirst({ where: { id, courseId } });
  if (!r) throw new Error("No such source file in this course. Use list_source_content.");
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const max = Math.min(100_000, Math.max(1000, Math.floor(opts.maxChars ?? 30_000)));
  const text = r.text.slice(offset, offset + max);
  const next = offset + text.length < r.text.length ? offset + text.length : null;
  return { id: r.id, name: r.name, note: r.note, chars: r.text.length, offset, text, next_offset: next };
}

export async function deleteSource(user: SessionUser, courseId: string, id: string) {
  if (user.role === "VIEWER") throw new Error("Viewers can't remove source content.");
  await requireCourse(user, courseId, "edit");
  const r = await prisma.sourceFile.findFirst({ where: { id, courseId } });
  if (!r) throw new Error("No such source file in this course.");
  await prisma.sourceFile.delete({ where: { id } });
  if (r.key && KEY.test(r.key)) await rm(file(r.key), { force: true });
  await audit(user, "source.removed", { type: "course", id: courseId, label: r.name });
}

/** The stored original, for collaborators to download. */
export async function openSource(user: SessionUser, id: string) {
  const r = await prisma.sourceFile.findUnique({ where: { id } });
  if (!r?.key || !KEY.test(r.key)) return null;
  await requireCourse(user, r.courseId, "view");
  const s = await stat(file(r.key)).catch(() => null);
  if (!s?.isFile()) return null;
  return { name: r.name, size: s.size, stream: createReadStream(file(r.key)) };
}
