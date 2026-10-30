/**
 * Rise 360 import (Phase-0 spike). Reads the course JSON that Rise embeds in
 * every web/SCORM/xAPI export and converts it to a CourseForge document,
 * reporting anything it couldn't convert. See docs/spikes/rise-import.md.
 *
 * This reads the user's own exported content for migration (interoperability);
 * it uses no Articulate code.
 */
import type { BlockInput, CourseInput } from "@courseforge/schema";

/* ---------------------------------------------------------------- extract */

const PATTERNS = [
  /deserialize\(\s*"([A-Za-z0-9+/=]+)"\s*\)/, // current exports: __fetchCourse → deserialize("…")
  /courseData\s*=\s*"([A-Za-z0-9+/=]+)"/, // older exports: window.courseData = "…"
  /__resolveJsonp\(\s*"course:[^"]*"\s*,\s*"([A-Za-z0-9+/=]+)"\s*\)/, // localised exports: locales/<id>.js
];

function b64decode(s: string): string {
  if (typeof Buffer !== "undefined") return Buffer.from(s, "base64").toString("utf8");
  return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
}

/** Pull the embedded course JSON out of a Rise export's index.html (or locale .js). */
export function extractRiseData(source: string): RiseData {
  for (const re of PATTERNS) {
    const m = source.match(re);
    if (!m) continue;
    const text = b64decode(m[1]!);
    try {
      return JSON.parse(text) as RiseData;
    } catch {
      throw new Error("Found Rise course data but it isn't plain JSON (likely LZW-compressed). Compressed payloads aren't supported yet.");
    }
  }
  throw new Error("No Rise course data found. Expected a Rise 360 web, SCORM or xAPI export (index.html).");
}

/* ------------------------------------------------------------------ types */

interface RiseMedia {
  image?: { key?: string; crushedKey?: string; useCrushedKey?: boolean; src?: string; originalUrl?: string; dimensions?: { originalWidth?: number; originalHeight?: number } };
}
interface RiseItem {
  id: string;
  type?: string;
  title?: string;
  heading?: string;
  paragraph?: string;
  description?: string;
  caption?: string;
  media?: RiseMedia;
  answers?: { id: string; title: string; correct?: boolean }[];
  feedback?: string;
  feedbackCorrect?: string;
  feedbackIncorrect?: string;
  front?: { description?: string; media?: RiseMedia };
  back?: { description?: string };
  [k: string]: unknown;
}
interface RiseBlock {
  id: string;
  type: string;
  family?: string;
  variant?: string;
  items?: RiseItem[];
  settings?: { backgroundType?: string; paddingTop?: number; paddingBottom?: number; entranceAnimation?: boolean };
}
interface RiseLesson {
  id: string;
  title: string;
  type: string;
  description?: string;
  items?: RiseBlock[];
}
export interface RiseData {
  course: {
    id: string;
    title: string;
    description?: string;
    theme?: { colorAccent?: string; coverPageType?: string; navigationRestricted?: boolean; showLessonCount?: boolean; animateBlockEntrance?: boolean };
    coverImage?: RiseMedia;
    lessons: RiseLesson[];
  };
}

export interface ImportReport {
  converted: number;
  skipped: { kind: string; count: number; reason: string }[];
}

/* ---------------------------------------------------------------- convert */

/** Rise wraps rich text in <div data-editor-id> and inline font-size spans; keep the semantic HTML. */
export function cleanHtml(html = ""): string {
  return html
    .replace(/<div[^>]*data-editor-id[^>]*>/g, "")
    .replace(/<\/div>/g, "")
    .replace(/<span[^>]*>/g, "")
    .replace(/<\/span>/g, "")
    .replace(/<br class="break-when-trailing">/g, "")
    .replace(/<p><\/p>/g, "")
    .trim();
}

const plain = (html = "") => cleanHtml(html).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();

const SURFACE: Record<string, string> = { LIGHT: "page", GRAY: "subtle", THEME: "brand", THEME_TINT: "brand-tint", DARK: "inverse", BLACK: "inverse" };

/** Rise padding is in 10px units (30px default = 3). */
function spacing(v?: number): "none" | "S" | "M" | "L" | "XL" {
  if (v === undefined) return "M";
  if (v <= 0) return "none";
  if (v <= 2) return "S";
  if (v <= 5) return "M";
  if (v <= 9) return "L";
  return "XL";
}

export interface ConvertOptions {
  /** Prefix for asset paths (Rise exports keep media under `assets/`). */
  assetBase?: string;
}

export function convertRise(data: RiseData, opts: ConvertOptions = {}): { course: CourseInput; report: ImportReport } {
  const base = opts.assetBase ?? "assets/";
  const skipped = new Map<string, { count: number; reason: string }>();
  let converted = 0;
  const skip = (kind: string, reason: string) => {
    const e = skipped.get(kind) ?? { count: 0, reason };
    e.count++;
    skipped.set(kind, e);
  };

  const media = (m?: RiseMedia) => {
    const img = m?.image;
    if (!img) return undefined;
    const file = img.useCrushedKey && img.crushedKey ? img.crushedKey : (img.key ?? img.src ?? img.originalUrl);
    if (!file) return undefined;
    return {
      src: /^https?:/.test(file) ? file : base + file,
      alt: "",
      width: img.dimensions?.originalWidth,
      height: img.dimensions?.originalHeight,
    };
  };

  const style = (b: RiseBlock) => ({
    surface: (SURFACE[b.settings?.backgroundType ?? "LIGHT"] ?? "page") as "page",
    paddingTop: spacing(b.settings?.paddingTop),
    paddingBottom: spacing(b.settings?.paddingBottom),
    entrance: (b.settings?.entranceAnimation === false ? "none" : "auto") as "auto",
  });

  const convertBlock = (b: RiseBlock): BlockInput[] => {
    const items = b.items ?? [];
    const v = (b.variant ?? "").toLowerCase();
    const common = { id: b.id, style: style(b) };
    const first = items[0];
    switch (b.type) {
      case "text": {
        if (v.includes("column")) return [{ ...common, type: "text", variant: "columns", content: { columns: items.map((i) => cleanHtml(i.paragraph)) } }];
        if (v === "table") break;
        const heading = first?.heading ? plain(first.heading) : undefined;
        const body = cleanHtml(first?.paragraph);
        const variant = heading && body ? "heading-paragraph" : heading ? "heading" : "paragraph";
        return [{ ...common, type: "text", variant, content: { heading, body } }];
      }
      case "statement": {
        if (v.includes("note")) return [{ ...common, type: "note", variant: "info", content: { body: cleanHtml(first?.paragraph) } }];
        const map: Record<string, "bold" | "rule" | "band" | "marker"> = { "statement a": "bold", "statement b": "rule", "statement c": "band", "statement d": "marker" };
        return [{ ...common, type: "statement", variant: map[v] ?? "bold", content: { text: cleanHtml(first?.paragraph) } }];
      }
      case "quote": {
        const variant = v.includes("image") || v.includes("background") ? "on-image" : v.endsWith("b") ? "large" : v.endsWith("c") ? "card" : "classic";
        if (v.includes("carousel") && items.length > 1) skip("quote carousel", "Carousel converted to its first quote");
        return [{ ...common, type: "quote", variant, content: { text: cleanHtml(first?.paragraph), name: first?.title ? plain(first.title) : undefined, image: media(first?.media) } }];
      }
      case "list": {
        const variant = v.includes("number") ? "numbered" : v.includes("check") ? "checklist" : "bulleted";
        return [{ ...common, type: "list", variant, content: { items: items.map((i) => ({ id: i.id, text: cleanHtml(i.paragraph) })) } }];
      }
      case "image": {
        const img = media(first?.media);
        if (!img) break;
        const variant = v.includes("hero") || v.includes("banner") ? "hero" : v.includes("full") ? "full" : v.includes("overlay") || v.includes("text on") ? "text-on-image" : v.includes("aside") || v.includes("text") ? "image-text" : "centered";
        return [{ ...common, type: "image", variant, content: { image: img, caption: first?.caption ? plain(first.caption) : undefined, heading: first?.heading ? plain(first.heading) : undefined, body: first?.paragraph ? cleanHtml(first.paragraph) : undefined } }];
      }
      case "divider": {
        if (b.family === "continue" || v === "continue") return [{ ...common, type: "continue", content: { label: plain(first?.title) || "Continue" } }];
        const variant = v.includes("number") ? "numbered" : v.includes("spacer") ? "spacer" : "line";
        return [{ ...common, type: "divider", variant, content: {} }];
      }
      case "interactive": {
        const panels = items.map((i) => ({ id: i.id, title: plain(i.title), body: cleanHtml(i.description), media: media(i.media) }));
        if (v === "accordion") return [{ ...common, type: "accordion", content: { items: panels } }];
        if (v === "tabs" && panels.length >= 2) return [{ ...common, type: "tabs", content: { items: panels } }];
        if ((v === "process" || v === "timeline") && panels.length >= 2) return [{ ...common, type: "process", variant: v === "timeline" ? "timeline" : "steps", content: { items: panels } }];
        if (v.includes("flashcard"))
          return [
            {
              ...common,
              type: "flashcards",
              variant: v.includes("stack") ? "stack" : "grid",
              content: { items: items.map((i) => ({ id: i.id, front: { text: cleanHtml(i.front?.description), image: media(i.front?.media) }, back: { text: cleanHtml(i.back?.description) } })) },
            },
          ];
        break;
      }
      case "knowledgeCheck": {
        const q = first;
        if (!q || !q.answers || (q.type !== "MULTIPLE_CHOICE" && q.type !== "MULTIPLE_RESPONSE")) break;
        return [
          {
            ...common,
            type: "knowledge-check",
            content: {
              kind: q.type === "MULTIPLE_RESPONSE" ? "multiple" : "single",
              question: cleanHtml(q.title),
              choices: q.answers.map((a) => ({ id: a.id, text: cleanHtml(a.title), correct: !!a.correct })),
              feedback: { correct: q.feedbackCorrect ? cleanHtml(q.feedbackCorrect) : q.feedback ? cleanHtml(q.feedback) : undefined, incorrect: q.feedbackIncorrect ? cleanHtml(q.feedbackIncorrect) : q.feedback ? cleanHtml(q.feedback) : undefined },
            },
          },
        ];
      }
    }
    skip(`${b.type}${b.variant ? ` / ${b.variant}` : ""}`, "No CourseForge equivalent yet");
    return [];
  };

  const lessons = data.course.lessons
    .filter((l) => {
      if (l.type === "blocks") return true;
      skip(`lesson: ${l.type}`, l.type === "section" ? "Sections become sidebar groups (not built yet)" : "Lesson type not supported yet");
      return false;
    })
    .map((l) => ({
      id: l.id,
      title: l.title,
      description: l.description ? cleanHtml(l.description) : undefined,
      blocks: (l.items ?? []).flatMap((b) => {
        const out = convertBlock(b);
        converted += out.length;
        return out;
      }),
    }));

  const t = data.course.theme ?? {};
  const cover = t.coverPageType ?? "";
  const course: CourseInput = {
    id: data.course.id,
    title: data.course.title,
    description: data.course.description ? cleanHtml(data.course.description) : undefined,
    cover: { layout: cover.startsWith("SPLIT") ? "split" : cover.includes("FULL") ? "full-bleed" : "split", image: media(data.course.coverImage), showLessonCount: t.showLessonCount ?? true },
    theme: { preset: "meridian", brand: { primary: t.colorAccent } },
    navigation: { restricted: !!t.navigationRestricted },
    lessons: lessons.length ? lessons : [{ id: "empty", title: "Untitled lesson", blocks: [] }],
  };
  return { course, report: { converted, skipped: [...skipped].map(([kind, v]) => ({ kind, ...v })) } };
}
