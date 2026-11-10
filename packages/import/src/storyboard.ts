import type { CourseInput } from "@courseforge/schema";
import { markdownToCourse } from "./markdown.ts";

/**
 * A Tavoro storyboard → a first-draft course (Tavoro docs/SUITE.md, step 3).
 *
 * Learner-facing words (on-screen text) become blocks, through the Markdown importer, so
 * headings, lists, notes (> [!TIP]) and knowledge checks ("Question?" + a task list)
 * convert the same way they do for an imported document. Everything meant for the
 * builder (narration, visual and interaction notes, developer notes, assessment items)
 * becomes build notes: review comments on the lesson, from "Storyboard", to resolve as
 * each is built. Nothing written for the team ever reaches learners.
 */

export type ScreenType = "intro" | "content" | "video" | "knowledge_check" | "interaction" | "assessment" | "summary";

export interface StoryboardScreen {
  id: string;
  title: string;
  type: ScreenType | string;
  /** Markdown. */
  onScreenText?: string | null;
  narration?: string | null;
  visualNotes?: string | null;
  interactionNotes?: string | null;
  developerNotes?: string | null;
  /** Objective statements this screen teaches. */
  objectives?: string[];
}

export interface StoryboardInput {
  title: string;
  /** Markdown. */
  description?: string | null;
  objectives?: string[];
  screens: StoryboardScreen[];
  /** The project's assessment items (prompt + kind), for the builder. */
  assessmentItems?: { prompt: string; type: string; objectives?: string[] }[];
  /** Where the storyboard lives, for the notes' context. */
  source?: { url?: string; project?: string };
}

export interface BuildNote {
  lessonId: string;
  blockId?: string;
  /** Short label, e.g. "Narration / VO", shown as the comment's context. */
  label: string;
  body: string;
}

const NOTE_FIELDS = [
  ["narration", "Narration / VO"],
  ["visualNotes", "Visual & media notes"],
  ["interactionNotes", "Interaction & branching"],
  ["developerNotes", "Developer notes"],
] as const;

const TYPE_HINT: Partial<Record<string, string>> = {
  video: "This screen is a video: add a video block (with captions or a transcript).",
  interaction: "This screen is an interaction: build it with a fitting block (tabs, accordion, labeled graphic, scenario, sorting…) or a custom canvas.",
  knowledge_check: "This screen is a knowledge check: if it didn't convert into a question block, add one.",
  assessment: "This screen is part of the assessment: consider a quiz lesson (scored) for these questions.",
};

let seq = 0;
const id = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Push Markdown headings down two levels, so a screen's "# Heading" stays inside its lesson. */
function demote(md: string) {
  return md.replace(/^(#{1,4})(\s)/gm, (_, h: string, s: string) => `${"#".repeat(Math.min(6, h.length + 2))}${s}`);
}

function blocksFor(title: string, md: string | null | undefined) {
  const body = (md ?? "").trim();
  if (!body) return [];
  // "# course / ## lesson" pins the levels, so the screen's own headings (pushed to ### and
  // below) become headings inside the lesson rather than lessons of their own.
  const { course } = markdownToCourse(`# Storyboard\n\n## ${title.replace(/\n/g, " ")}\n\n${demote(body)}\n`);
  return course.lessons.flatMap((l) => l.blocks ?? []);
}

export function storyboardToCourse(sb: StoryboardInput): { course: Omit<CourseInput, "id">; notes: BuildNote[] } {
  type LessonIn = CourseInput["lessons"][number];
  const lessons: LessonIn[] = [];
  const notes: BuildNote[] = [];

  for (const s of sb.screens) {
    const title = s.title.trim() || "Untitled screen";
    const blocks = blocksFor(title, s.onScreenText);
    // A knowledge check follows the screen it checks: it joins the previous lesson.
    const joinPrevious = s.type === "knowledge_check" && lessons.length > 0;
    let lesson: LessonIn;
    if (joinPrevious) {
      lesson = lessons[lessons.length - 1]!;
      lesson.blocks = [...(lesson.blocks ?? []), ...blocks];
    } else {
      lesson = { id: id("l"), type: "lesson", title, blocks };
      lessons.push(lesson);
    }
    const anchor = blocks[0] && "id" in blocks[0] ? (blocks[0] as { id: string }).id : undefined;
    const add = (label: string, body: string) => notes.push({ lessonId: lesson.id!, blockId: anchor, label: joinPrevious ? `${title}: ${label}` : label, body });
    if (!blocks.length) add("On-screen text", "This screen had no on-screen text in the storyboard yet.");
    const hint = TYPE_HINT[s.type];
    if (hint) add("Screen type", hint);
    for (const [k, label] of NOTE_FIELDS) {
      const v = s[k]?.trim();
      if (v) add(label, v);
    }
    if (s.objectives?.length) add("Objectives", s.objectives.map((o) => `• ${o}`).join("\n"));
  }

  if (!lessons.length) lessons.push({ id: id("l"), type: "lesson", title: "Introduction", blocks: [] });

  if (sb.assessmentItems?.length) {
    const last = lessons[lessons.length - 1]!;
    notes.push({
      lessonId: last.id!,
      label: "Assessment items",
      body: `The project's assessment items, to build as questions (a quiz lesson, or knowledge checks):\n\n${sb.assessmentItems
        .map((a, i) => `${i + 1}. ${a.prompt} (${a.type.replace(/_/g, " ")})${a.objectives?.length ? `\n   Objectives: ${a.objectives.join("; ")}` : ""}`)
        .join("\n")}`,
    });
  }

  const parts: string[] = [];
  const desc = sb.description?.trim();
  if (desc) parts.push(`<p>${esc(desc.replace(/\s+/g, " ")).slice(0, 600)}</p>`);
  if (sb.objectives?.length) parts.push(`<p><strong>You'll be able to:</strong></p><ul>${sb.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>`);

  return {
    course: { title: sb.title.trim().slice(0, 200) || "Untitled course", ...(parts.length ? { description: parts.join("") } : {}), lessons } as Omit<CourseInput, "id">,
    notes,
  };
}
