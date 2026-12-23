import "server-only";
import { readCourse, setBlockField, setCourseFields, setLessonField } from "@carmia/collab";
import type * as Y from "yjs";

type Place = { lessonId?: string; lessonTitle?: string; blockId?: string; path: (string | number)[] };

/** Replace every use of `from` srcs with `to` in a live course document; returns where. Keeps a picture's width/height in step. */
export function replaceImageInDoc(doc: Y.Doc, from: Set<string>, to: { src: string; width?: number; height?: number }): (Place & { was: string })[] {
  const course = readCourse(doc);
  const found: (Place & { was: string })[] = [];
  const walk = (v: unknown, path: (string | number)[], parent?: Record<string, unknown>) => {
    if (typeof v === "string" && from.has(v)) {
      const isMedia = path.at(-1) === "src" && parent && ("width" in parent || "height" in parent || "alt" in parent);
      const li = path[0] === "lessons" ? (path[1] as number) : undefined;
      const lesson = li !== undefined ? course.lessons[li] : undefined;
      found.push({ was: v, path, ...(lesson && { lessonId: lesson.id, lessonTitle: lesson.title }), ...(lesson && path[2] === "blocks" && { blockId: lesson.blocks[path[3] as number]?.id }) });
      const set = (p: (string | number)[], value: unknown) => {
        if (lesson && path[2] === "blocks") setBlockField(doc, lesson.blocks[path[3] as number]!.id, p.slice(4), value);
        else if (lesson) setLessonField(doc, lesson.id, p.slice(2), value);
        else setCourseFields(doc, p.reduceRight<unknown>((acc, k) => ({ [k]: acc }), value) as never);
      };
      set(path, to.src);
      if (isMedia && to.width && to.height) {
        const base = path.slice(0, -1);
        set([...base, "width"], to.width);
        set([...base, "height"], to.height);
      }
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, [...path, k], v as Record<string, unknown>);
  };
  walk(course, []);
  return found;
}
