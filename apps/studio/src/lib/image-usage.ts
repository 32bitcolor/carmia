import "server-only";
import { tryReadCourse } from "@courseforge/collab";
import * as Y from "yjs";
import { prisma } from "./db";

export interface ImageUse {
  courseId: string;
  courseTitle: string;
  /** Where in the course: a lesson's block, or a course-level spot (cover, header, author). */
  lessonId?: string;
  lessonTitle?: string;
  blockId?: string;
  /** JSON path of the field holding the image, e.g. ["lessons", 0, "blocks", 3, "content", "image", "src"]. */
  path: (string | number)[];
}

/** Every place in the given courses (or all courses) that uses one of these image addresses. */
export async function findImageUsage(srcs: string[], courseIds?: string[]): Promise<Map<string, ImageUse[]>> {
  const want = new Set(srcs);
  const out = new Map<string, ImageUse[]>(srcs.map((s) => [s, []]));
  if (!want.size) return out;
  const rows = await prisma.course.findMany({ where: { deletedAt: null, ...(courseIds && { id: { in: courseIds } }) }, select: { id: true, title: true, yjsState: true } });
  for (const r of rows) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(r.yjsState));
    const c = tryReadCourse(doc);
    if (!c) continue;
    const walk = (v: unknown, path: (string | number)[]) => {
      if (typeof v === "string") {
        if (want.has(v)) {
          const li = path[0] === "lessons" ? (path[1] as number) : undefined;
          const lesson = li !== undefined ? c.lessons[li] : undefined;
          const bi = lesson && path[2] === "blocks" ? (path[3] as number) : undefined;
          out.get(v)!.push({ courseId: r.id, courseTitle: c.title || r.title, ...(lesson && { lessonId: lesson.id, lessonTitle: lesson.title }), ...(bi !== undefined && lesson && { blockId: lesson.blocks[bi]?.id }), path });
        }
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
    };
    walk(c, []);
  }
  return out;
}

type CourseImages = { updatedAt: number; srcs: Set<string> };
const g = globalThis as { __cfImageIndex?: Map<string, CourseImages> };

/**
 * Which courses use each /assets/ image: src → course ids. Cached per course and refreshed only
 * for courses saved since the last look, so the image library can filter by "used" cheaply.
 */
export async function imageUsageIndex(): Promise<Map<string, Set<string>>> {
  const cache = (g.__cfImageIndex ??= new Map());
  const rows = await prisma.course.findMany({ where: { deletedAt: null }, select: { id: true, updatedAt: true } });
  const live = new Set(rows.map((r) => r.id));
  for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
  const stale = rows.filter((r) => cache.get(r.id)?.updatedAt !== r.updatedAt.getTime());
  for (let i = 0; i < stale.length; i += 50) {
    const batch = await prisma.course.findMany({ where: { id: { in: stale.slice(i, i + 50).map((r) => r.id) } }, select: { id: true, updatedAt: true, yjsState: true } });
    for (const r of batch) {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, new Uint8Array(r.yjsState));
      const srcs = new Set<string>();
      const walk = (v: unknown) => {
        if (typeof v === "string") {
          if (v.startsWith("/assets/")) srcs.add(v);
        } else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") Object.values(v).forEach(walk);
      };
      walk(tryReadCourse(doc));
      cache.set(r.id, { updatedAt: r.updatedAt.getTime(), srcs });
    }
  }
  const index = new Map<string, Set<string>>();
  for (const [courseId, c] of cache) for (const s of c.srcs) (index.get(s) ?? index.set(s, new Set()).get(s)!).add(courseId);
  return index;
}
