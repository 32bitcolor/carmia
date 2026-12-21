"use client";

/** Values the editor derives from the course: its resolved theme and swatches, deck slide numbers, lesson numbering, peer highlights. */
import { courseBackgrounds, resolveTheme, themeToCss } from "@carmia/design";
import type { Course, Lesson } from "@carmia/schema";
import { useMemo } from "react";
import type { Peer } from "../use-course-doc";

/** The course's resolved theme and its CSS, plus the brand colors every color picker offers. */
export function useCourseTheme(course: Course | null) {
  const backgrounds = course ? courseBackgrounds(course).sort().join(",") : "";
  const theme = useMemo(() => (course ? resolveTheme(course.theme, backgrounds ? backgrounds.split(",") : []) : null), [course?.theme, backgrounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const css = useMemo(() => (theme ? themeToCss(theme) : ""), [theme]);
  // Brand colors for every color picker: the course's swatches (a kit's palette), else its brand colors.
  const swatchKey = course ? [...(course.theme.swatches ?? []), course.theme.brand.primary, course.theme.brand.secondary, course.theme.brand.accent].join(",") : "";
  const swatches = useMemo(() => [...new Set(swatchKey.split(",").map((c) => c.trim().toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)))], [swatchKey]);
  return { theme, css, swatches };
}

/** Training Decks: the number of this lesson's first slide (title slide, then one per block or joined group). */
export function deckFirstSlide(course: Course, lesson: Lesson): number | undefined {
  if (course.format !== "deck" || lesson.type === "quiz") return undefined;
  const slidesIn = (l: Lesson) => {
    if (l.type === "quiz") return 1;
    const shown = l.blocks.filter((b) => b.type !== "continue");
    return Math.max(1, shown.filter((b, i) => i === shown.length - 1 || !b.style?.joinNext).length);
  };
  const lessonIndex = course.lessons.indexOf(lesson);
  return (course.cover.enabled !== false ? 1 : 0) + course.lessons.slice(0, lessonIndex).reduce((n, l) => n + slidesIn(l), 0) + 1;
}

/** The lesson header's eyebrow: "Quiz", "Lesson 2 of 5" or both. Rise's "Include in lesson count": a quiz can stay out of the numbering. */
export function lessonEyebrow(course: Course, lesson: Lesson): string {
  const counted = course.lessons.filter((l) => !(l.type === "quiz" && l.quiz?.countInLessons === false));
  const n = counted.findIndex((l) => l.id === lesson.id);
  return `${lesson.type === "quiz" ? "Quiz" : ""}${lesson.type === "quiz" && n >= 0 ? " · " : ""}${n >= 0 ? `Lesson ${n + 1} of ${counted.length}` : ""}`;
}

/** CSS that outlines each block a co-editor is on, in their color and with their name. */
export function peerHighlightCss(peers: Peer[]): string {
  const peerOn = new Map(peers.filter((p) => p.blockId).map((p) => [p.blockId!, p]));
  return [...peerOn].map(([id, p]) => `[data-block-id="${id}"]{--ed-peer:${p.color}}[data-block-id="${id}"]::after{content:"${p.name.replace(/["\\]/g, "")}";display:block}`).join("");
}
