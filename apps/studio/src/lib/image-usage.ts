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
