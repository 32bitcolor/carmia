/** Training Deck slide numbers and names for the slide editor (pure, shared with its tests). */
import { lessonSlides } from "@carmia/collab";
import type { Block, Course } from "@carmia/schema";

/** How many slides each lesson shows (a quiz or an empty lesson is one), and the deck's total, title slide included. */
export function deckNumbers(course: Course) {
  const first = new Map<string, number>();
  let n = course.cover.enabled !== false ? 1 : 0;
  for (const l of course.lessons) {
    first.set(l.id, n + 1);
    n += l.type === "quiz" ? 1 : Math.max(1, lessonSlides(l.blocks).length);
  }
  return { first, total: n };
}

const strip = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

/** A short name for a slide (its first heading or text), for its thumbnail's label. */
export function slideName(blocks: Block[]): string {
  for (const b of blocks) {
    const c = b.content as Record<string, unknown>;
    for (const k of ["heading", "title", "text", "body", "caption"]) {
      const v = c[k];
      if (typeof v === "string" && strip(v)) {
        const s = strip(v);
        return s.length > 60 ? `${s.slice(0, 59).trimEnd()}…` : s;
      }
    }
  }
  return "";
}

