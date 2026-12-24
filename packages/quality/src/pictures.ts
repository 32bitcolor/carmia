import { BLOCK_CATALOG, type Course, type Media } from "@carmia/schema";
import { mathAsText } from "@carmia/schema/text-style";

const plain = (html: string) => mathAsText(html).replace(/<\/(?:p|li|h\d|div)>|<br[^>]*>/g, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** Every Media object inside a value, with its path. */
export function mediaIn(value: unknown, path: string, out: { path: string; m: Media; beside: Record<string, unknown> }[] = [], parent: Record<string, unknown> = {}) {
  if (Array.isArray(value)) value.forEach((v, i) => mediaIn(v, `${path}.${i}`, out, parent));
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.src === "string" && "focal" in o && "alt" in o) out.push({ path, m: o as unknown as Media, beside: parent });
    else for (const [k, v] of Object.entries(o)) mediaIn(v, `${path}.${k}`, out, o);
  }
  return out;
}

export interface CoursePicture {
  /** Steady while the picture stays where it is. */
  key: string;
  src: string;
  alt: string;
  decorative: boolean;
  /** What holds it, and the dot path inside that. */
  owner: { kind: "cover" } | { kind: "block"; lessonId: string; blockId: string } | { kind: "lesson"; lessonId: string } | { kind: "bank"; bankId: string };
  path: string;
  /** Where it is, in words: "Safety basics" and "Gallery, 2". */
  lesson: string;
  place: string;
  /** The words that go with it (its caption, title or question), if any. */
  near: string;
}

const NEAR = ["caption", "name", "title", "heading", "prompt", "question", "label", "front", "text", "body"];
function nearby(...holders: Record<string, unknown>[]): string {
  for (const h of holders)
    for (const k of NEAR) {
      const v = h[k];
      const t = typeof v === "string" ? plain(v) : "";
      if (t) return t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t;
    }
  return "";
}
/** "content.items.1.image" → ", 2": which one, when there are several. */
const which = (path: string) => path.split(".").filter((s) => /^\d+$/.test(s)).map((s) => `, ${Number(s) + 1}`).join("");

/** Every picture learners can meet, in course order: the cover, blocks, quiz questions and question banks. */
export function coursePictures(course: Course): CoursePicture[] {
  const out: CoursePicture[] = [];
  const add = (owner: CoursePicture["owner"], id: string, lesson: string, place: string, near: string, path: string, m: Media) =>
    out.push({ key: `${id}:${path}`, src: m.src, alt: m.alt, decorative: m.decorative, owner, path, lesson, place, near });
  if (course.cover.image) add({ kind: "cover" }, "cover", "Cover", "Cover image", course.title, "cover.image", course.cover.image);
  for (const l of course.lessons) {
    for (const b of l.blocks) for (const { path, m, beside } of mediaIn(b.content, "content")) add({ kind: "block", lessonId: l.id, blockId: b.id }, b.id, l.title, `${BLOCK_CATALOG[b.type].label}${which(path)}`, nearby(beside, b.content as Record<string, unknown>), path, m);
    l.quiz?.questions.forEach((q, i) => {
      for (const { path, m, beside } of mediaIn(q, `quiz.questions.${i}`)) add({ kind: "lesson", lessonId: l.id }, l.id, l.title, `Question ${i + 1}`, nearby(beside, q as unknown as Record<string, unknown>), path, m);
    });
  }
  for (const bank of course.banks)
    bank.questions.forEach((q, i) => {
      for (const { path, m, beside } of mediaIn(q, `questions.${i}`)) add({ kind: "bank", bankId: bank.id }, bank.id, bank.title, `Question bank, question ${i + 1}`, nearby(beside, q as unknown as Record<string, unknown>), path, m);
    });
  return out;
}

export const needsAlt = (p: Pick<CoursePicture, "alt" | "decorative">) => !p.decorative && !p.alt.trim();
