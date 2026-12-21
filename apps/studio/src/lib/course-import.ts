import "server-only";
import { randomBytes } from "node:crypto";
import { importFile, type ImportReport } from "@carmia/import";
import { Course, type CourseInput } from "@carmia/schema";
import { importUrlImage } from "./asset-import";
import { processImage, saveAsset } from "./assets";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { listedCourseIds } from "./access";
import { defaultKit, getKit, kitStart } from "./brand-kits";
import { createCourse } from "./courses";
import { prisma } from "./db";

/** Largest file the importer reads in one request (the edge allows 100 MB uploads). */
export const IMPORT_MAX = 100 * 1024 * 1024;
/** Largest file a bulk import takes (sent in chunks): big Rise exports with video run to hundreds of MB. */
export const BULK_IMPORT_MAX = 600 * 1024 * 1024;

/** Where an import is in its work, for the live status panel. */
export type ImportStage = "reading" | "converting" | "saving";

export interface ImportOptions {
  /** PowerPoint: include speaker notes. */
  notes?: boolean;
  /** PowerPoint: import as a Training Deck. */
  deck?: boolean;
  /** Put the course in this folder (the caller checks the person may add courses there). */
  folderId?: string | null;
  /** Apply this brand kit (any format, Rise too). Otherwise documents get the default kit and Rise courses keep their colors. */
  kitId?: string | null;
  /** Called as the import moves on. */
  onStage?: (stage: ImportStage) => void | Promise<void>;
  /** Largest file accepted (default IMPORT_MAX). */
  max?: number;
}
/** Web images (Markdown / HTML links) copied into the asset library per import. */
const MAX_REMOTE = 40;

export interface CourseImport {
  courseId: string;
  title: string;
  lessons: number;
  blocks: number;
  images: number;
  report: ImportReport;
  /** Another course the person can see already has this title. */
  duplicateOf?: { id: string; title: string };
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
 * pictures in the asset library (normalized like uploads), copy linked web
 * pictures, apply the organization's default brand kit (documents only; Rise
 * courses keep their colors), and create the course.
 */
export async function importCourse(user: SessionUser, name: string, data: Uint8Array, opts: ImportOptions = {}): Promise<CourseImport> {
  if (user.role === "VIEWER") throw new Error("Viewers can't create courses.");
  const max = opts.max ?? IMPORT_MAX;
  if (data.byteLength > max) throw new Error(`That file is larger than ${Math.round(max / 1024 / 1024)} MB.`);
  await opts.onStage?.("converting");
  const { course, report, media } = await importFile(name, data, { notes: opts.notes, deck: opts.deck });
  await opts.onStage?.("saving");

  // Pictures from the file → assets.
  const stored = new Map<string, { src: string; width: number; height: number } | null>();
  /** Video, audio and other files that couldn't be stored (by name), so the report can say which. */
  const lostFiles: string[] = [];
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
        lostFiles.push(m.name);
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
  // A video, audio or embed block's own link (a Vimeo or YouTube player) is not a picture: leave it be.
  const players = new Set<string>();
  for (const l of course.lessons ?? []) for (const b of (l as { blocks?: { type?: string; content?: { src?: unknown } }[] }).blocks ?? []) if (["video", "audio", "embed"].includes(b.type ?? "") && typeof b.content?.src === "string") players.add(b.content.src);
  eachMedia(course, (m) => {
    if (/^https:\/\//.test(m.src) && !players.has(m.src) && remote.size < MAX_REMOTE) remote.set(m.src, null);
  });
  // Any other link that turns out not to be a picture isn't a failed picture either.
  const notPictures = new Set<string>();
  await Promise.all(
    [...remote.keys()].map(async (src) => {
      remote.set(
        src,
        await importUrlImage(src, user.id).catch((e: unknown) => {
          if (e instanceof Error && /didn't return an image/.test(e.message)) notPictures.add(src);
          return null;
        }),
      );
    }),
  );

  const remoteFailed = [...remote].filter(([src, v]) => !v && !notPictures.has(src)).length;
  if (remoteFailed) report.notes.push(`${remoteFailed} web picture${remoteFailed === 1 ? "" : "s"} couldn't be copied into your media library, so ${remoteFailed === 1 ? "it still loads" : "they still load"} from the original website. If that site changes, ${remoteFailed === 1 ? "it" : "they"} will break.`);
  if (remote.size >= MAX_REMOTE) report.notes.push(`Only the first ${MAX_REMOTE} web pictures were copied into your media library; the rest still load from their websites.`);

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
    const pictures = unreadable - lostFiles.length;
    if (pictures > 0) report.notes.push(`${pictures} picture${pictures === 1 ? "" : "s"} couldn't be read (unsupported image format) and ${pictures === 1 ? "was" : "were"} left out, with the block${pictures === 1 ? "" : "s"} that showed ${pictures === 1 ? "it" : "them"}.`);
    if (lostFiles.length) report.notes.push(`${lostFiles.length === 1 ? "A media file" : `${lostFiles.length} media files`} couldn't be saved and ${lostFiles.length === 1 ? "was" : "were"} left out, with the blocks that used them: ${lostFiles.slice(0, 5).join(", ")}${lostFiles.length > 5 ? "…" : ""}.`);
  }

  const input = course as Omit<CourseInput, "id"> & { id?: string };
  delete input.id;
  if (opts.kitId) {
    const kit = await getKit(opts.kitId);
    if (!kit) throw new Error("The brand kit chosen for this import no longer exists.");
    const start = kitStart(kit);
    input.theme = start.theme;
    if (start.logo) input.cover = { ...input.cover, logo: start.logo } as typeof input.cover;
  } else if (report.format !== "rise") {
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
  const title = course.title.trim();
  const visible = await listedCourseIds(user).catch(() => [] as string[]);
  const dupe = title ? await prisma.course.findFirst({ where: { title: { equals: title, mode: "insensitive" }, deletedAt: null, id: { in: visible } }, select: { id: true, title: true } }) : null;
  const id = await createCourse(user.id, input, { folderId: opts.folderId ?? null });
  const blocks = course.lessons.reduce((n, l) => n + (l.blocks?.length ?? 0), 0);
  await audit(user, "course.imported", { type: "course", id, label: course.title }, { file: name.slice(0, 200), format: report.format, lessons: course.lessons.length, blocks });
  return { courseId: id, title: course.title, lessons: course.lessons.length, blocks, images, report, ...(dupe && { duplicateOf: dupe }) };
}
