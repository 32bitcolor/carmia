import type { Course, Lesson } from "@courseforge/schema";

/** Rise's "Include in lesson count": a quiz can stay out of the lesson numbering and the progress. */
export const counts = (l: Lesson) => !(l.type === "quiz" && l.quiz?.countInLessons === false);

/** "Lesson n of total" for a lesson, or null when it isn't counted. */
export function lessonNumber(course: Course, id: string): { n: number; total: number } | null {
  const counted = course.lessons.filter(counts);
  const n = counted.findIndex((l) => l.id === id);
  return n < 0 ? null : { n: n + 1, total: counted.length };
}

/** Share of the counted lessons that are done (0–1). */
export function progressOf(course: Course, done: string[]): number {
  const counted = course.lessons.filter(counts);
  return counted.length ? counted.filter((l) => done.includes(l.id)).length / counted.length : 0;
}
