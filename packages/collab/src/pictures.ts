import type * as Y from "yjs";
import { setBankField, setBlockField, setCourseFields, setLessonField } from "./index.ts";

/** Where a picture is (coursePictures in @carmia/quality finds them all). */
export interface PicturePlace {
  owner: { kind: "cover" } | { kind: "block"; blockId: string } | { kind: "lesson"; lessonId: string } | { kind: "bank"; bankId: string };
  path: string;
}

/** Change a picture's alt text, or mark it decorative, wherever it is. */
export function setPictureAlt(doc: Y.Doc, p: PicturePlace, patch: { alt?: string; decorative?: boolean }): void {
  const o = p.owner;
  if (o.kind === "cover") return setCourseFields(doc, { cover: { image: patch } } as Parameters<typeof setCourseFields>[1]);
  const path = p.path.split(".").map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  for (const [k, v] of Object.entries(patch)) {
    if (o.kind === "block") setBlockField(doc, o.blockId, [...path, k], v);
    else if (o.kind === "lesson") setLessonField(doc, o.lessonId, [...path, k], v);
    else setBankField(doc, o.bankId, [...path, k], v);
  }
}
