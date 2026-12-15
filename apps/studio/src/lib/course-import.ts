import "server-only";
import { randomBytes } from "node:crypto";
import { importFile, type ImportReport } from "@courseforge/import";
import { Course, type CourseInput } from "@courseforge/schema";
import { importUrlImage } from "./asset-import";
import { processImage, saveAsset } from "./assets";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { defaultKit, kitStart } from "./brand-kits";
import { createCourse } from "./courses";
import { prisma } from "./db";

/** Largest file the importer reads (the edge allows 100 MB uploads). */
export const IMPORT_MAX = 100 * 1024 * 1024;
/** Web images (Markdown / HTML links) copied into the asset library per import. */
const MAX_REMOTE = 40;

export interface CourseImport {
  courseId: string;
  title: string;
  lessons: number;
  blocks: number;
  images: number;
  report: ImportReport;
}

/** Visit every { src } object (images) in the course. */
function eachMedia(v: unknown, fn: (m: { src: string; width?: number; height?: number }) => void) {
  if (Array.isArray(v)) v.forEach((x) => eachMedia(x, fn));
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.src === "string") fn(o as { src: string });
    Object.values(o).forEach((x) => eachMedia(x, fn));
  }
}

/**
 * Import a document or Rise export as a new course: convert it, store its
 * pictures in the asset library (normalised like uploads), copy linked web
 * pictures, apply the organisation's default brand kit (documents only; Rise
 * courses keep their colours), and create the course.
 */
export async function importCourse(user: SessionUser, name: string, data: Uint8Array, opts: { notes?: boolean; deck?: boolean } = {}): Promise<CourseImport> {
  if (user.role === "VIEWER") throw new Error("Viewers can't create courses.");
  if (data.byteLength > IMPORT_MAX) throw new Error("That file is larger than 100 MB.");
  const { course, report, media } = await importFile(name, data, opts);

  // Pictures from the file → assets.
  const stored = new Map<string, { src: string; width: number; height: number } | null>();
  for (const [key, m] of media) {
    // Video, audio, captions, documents and fonts (from Rise exports) are stored as they are.
    if (/^(video|audio|font)\/|^text\/vtt$|^application\//.test(m.type)) {
      const ext = (m.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
      const k = `${randomBytes(12).toString("hex")}.${ext}`;
      try {
        await saveAsset(k, Buffer.from(m.data));
        await prisma.asset.create({ data: { key: k, name: m.name.slice(0, 200), mime: m.type, bytes: m.data.byteLength, uploaderId: user.id } });
        stored.set(key, { src: `/assets/${k}`, width: 0, height: 0 });
      } catch {
        stored.set(key, null);
      }
      continue;
    }
    if (!m.type.startsWith("image/") || /emf|wmf/.test(m.type)) {
      stored.set(key, null);
      continue;
    }
    try {
      const img = await processImage(Buffer.from(m.data));
      const k = `${randomBytes(12).toString("hex")}.webp`;
      await saveAsset(k, img.data);
      await prisma.asset.create({ data: { key: k, name: m.name.slice(0, 200), mime: "image/webp", width: img.width, height: img.height, bytes: img.data.length, uploaderId: user.id } });
      stored.set(key, { src: `/assets/${k}`, width: img.width, height: img.height });
    } catch {
      stored.set(key, null);
    }
  }
  // Linked web pictures → assets (best effort; on failure the link is kept).
  const remote = new Map<string, { src: string; width: number; height: number } | null>();
  eachMedia(course, (m) => {
    if (/^https:\/\//.test(m.src) && remote.size < MAX_REMOTE) remote.set(m.src, null);
  });
  await Promise.all(
    [...remote.keys()].map(async (src) => {
      remote.set(src, await importUrlImage(src, user.id).catch(() => null));
    }),
  );

  let images = 0;
  let unreadable = 0;
  eachMedia(course, (m) => {
    const hit = m.src.startsWith("media:") ? stored.get(m.src.slice(6)) : remote.get(m.src);
    if (hit) {
      Object.assign(m, hit.width ? { src: hit.src, width: hit.width, height: hit.height } : { src: hit.src });
      images++;
    } else if (m.src.startsWith("media:")) {
      m.src = "";
      unreadable++;
    }
  });
  // Blocks whose picture couldn't be stored would fail validation: drop them.
  if (unreadable) {
    for (const l of course.lessons) l.blocks = (l.blocks ?? []).filter((b) => !JSON.stringify(b).includes('"src":""'));
    if (course.cover?.image && !course.cover.image.src) delete course.cover.image;
    report.notes.push(`${unreadable} picture${unreadable === 1 ? "" : "s"} couldn't be read (unsupported image format) and ${unreadable === 1 ? "was" : "were"} left out.`);
  }

  const input = course as Omit<CourseInput, "id"> & { id?: string };
  delete input.id;
  if (report.format !== "rise") {
    const kit = await defaultKit();
    if (kit) {
      const start = kitStart(kit);
      input.theme = start.theme;
      if (start.logo) input.cover = { ...input.cover, logo: start.logo } as typeof input.cover;
    }
  }
  const parsed = Course.safeParse({ ...input, id: "check" });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new Error(`The converted course didn't validate (${issue.path.join(".")}: ${issue.message}). Please report this file.`);
  }
  const id = await createCourse(user.id, input);
  const blocks = course.lessons.reduce((n, l) => n + (l.blocks?.length ?? 0), 0);
  await audit(user, "course.imported", { type: "course", id, label: course.title }, { file: name.slice(0, 200), format: report.format, lessons: course.lessons.length, blocks });
  return { courseId: id, title: course.title, lessons: course.lessons.length, blocks, images, report };
}
