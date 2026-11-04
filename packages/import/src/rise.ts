/**
 * Rise 360 import (Phase-0 spike). Reads the course JSON that Rise embeds in
 * every web/SCORM/xAPI export and converts it to a CourseForge document,
 * reporting anything it couldn't convert. See docs/spikes/rise-import.md.
 *
 * This reads the user's own exported content for migration (interoperability);
 * it uses no Articulate code.
 */
import type { BlockInput, CourseInput } from "@courseforge/schema";
import { plainText, richText, tableFromHtml } from "./html.ts";
import { makeIds, Report } from "./types.ts";

/* ---------------------------------------------------------------- extract */

const PATTERNS = [
  /deserialize\(\s*"([A-Za-z0-9+/=]+)"\s*\)/, // current exports: __fetchCourse → deserialize("…")
  /courseData\s*=\s*"([A-Za-z0-9+/=]+)"/, // older exports: window.courseData = "…"
  /__resolveJsonp\(\s*"course:[^"]*"\s*,\s*"([A-Za-z0-9+/=]+)"\s*\)/, // localised exports: locales/<id>.js
  /__jsonp\(\s*"runtime-data\.js"\s*,\s*"([A-Za-z0-9+/=]+)"\s*\)/, // 2024+ exports: scormcontent/runtime-data.js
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
  settings?: { backgroundType?: string; backgroundColor?: string; paddingTop?: number; paddingBottom?: number; entranceAnimation?: boolean; imagePosition?: string };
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

export interface ImportReport {
  converted: number;
  skipped: { kind: string; count: number; reason: string }[];
}

/** Rise wraps rich text in <div data-editor-id> and inline font-size spans; keep the semantic HTML. */
export function cleanHtml(html = ""): string {
  return richText(html, new Report()).body;
}

const SURFACE: Record<string, string> = { LIGHT: "page", GRAY: "subtle", THEME: "brand", THEME_TINT: "brand-tint", DARK: "inverse", BLACK: "inverse" };

/** Rise padding is in 10px units (30px default = 3). */
function spacing(v?: number): "none" | "S" | "M" | "L" | "XL" {
  if (v === undefined || v === null) return "M";
  if (v <= 0) return "none";
  if (v <= 2) return "S";
  if (v <= 5) return "M";
  if (v <= 9) return "L";
  return "XL";
}

/** A custom background colour → the nearest surface (dark → inverse, tinted → subtle, white → page). */
function surfaceFor(settings: RiseBlock["settings"]): string {
  const t = settings?.backgroundType ?? "LIGHT";
  if (t !== "COLOR") return SURFACE[t] ?? "page";
  const hex = /^#?([0-9a-f]{6})$/i.exec(settings?.backgroundColor ?? "")?.[1];
  if (!hex) return "page";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return lum < 0.45 ? "inverse" : lum > 0.98 ? "page" : "subtle";
}

export interface ConvertOptions {
  /** Prefix for asset paths (Rise exports keep media under `assets/`). */
  assetBase?: string;
}

const VIDEO_HOST = /(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com)/i;

export function convertRise(data: RiseData, opts: ConvertOptions = {}): { course: CourseInput; report: ImportReport } {
  const base = opts.assetBase ?? "assets/";
  const r = new Report();
  const id = makeIds("r");
  const rich = (html?: string, heading = false) => richText(html ?? "", r, { heading });
  /** Rich text as inline content (list items, choices): one paragraph's worth. */
  const inlineRich = (html?: string) => rich(html).body.replace(/^<p>([\s\S]*)<\/p>$/, "$1").replace(/<\/p><p>/g, "<br>");

  const media = (m?: RiseMedia) => {
    const img = m?.image;
    if (!img) return undefined;
    const file = img.useCrushedKey && img.crushedKey ? img.crushedKey : (img.key ?? img.src ?? img.originalUrl);
    if (!file) return undefined;
    return {
      src: /^https?:/.test(file) ? file : base + file,
      alt: (img as { altText?: string }).altText ?? "",
      ...(img.dimensions?.originalWidth && img.dimensions.originalHeight && { width: img.dimensions.originalWidth, height: img.dimensions.originalHeight }),
    };
  };
  const fileMedia = (m?: { key?: string; src?: string; originalUrl?: string }) => {
    const file = m?.key ?? m?.src;
    return file ? (/^https?:/.test(file) ? file : base + file) : undefined;
  };

  const style = (b: RiseBlock) => ({
    surface: surfaceFor(b.settings) as "page",
    paddingTop: spacing(b.settings?.paddingTop),
    paddingBottom: spacing(b.settings?.paddingBottom),
    entrance: (b.settings?.entranceAnimation === false ? "none" : "auto") as "auto",
  });

  /** A Rise question (knowledge check or quiz item). Rise's question-level `correct` / `corrects` are authoritative. */
  const question = (q: RiseItem): Record<string, unknown> | null => {
    const answers = (q.answers ?? []) as (NonNullable<RiseItem["answers"]>[number] & { matchTitle?: string; feedback?: string })[];
    const feedback = {
      ...((q.feedbackCorrect || q.feedback) && { correct: rich(q.feedbackCorrect || q.feedback).body }),
      ...((q.feedbackIncorrect || q.feedback) && { incorrect: rich(q.feedbackIncorrect || q.feedback).body }),
    };
    const text = rich(q.title).body || "<p>Question</p>";
    const t = q.type ?? "";
    if (t === "MULTIPLE_CHOICE" || t === "MULTIPLE_RESPONSE") {
      const multi = t === "MULTIPLE_RESPONSE";
      const corrects = new Set<string>(multi ? ((q.corrects as string[] | undefined) ?? answers.filter((a) => a.correct).map((a) => a.id)) : [String(q.correct ?? answers.find((a) => a.correct)?.id ?? "")]);
      const choices = answers.map((a) => ({ id: id(), text: rich(a.title).body || "<p></p>", correct: corrects.has(a.id), ...(a.feedback && plainText(a.feedback) && { feedback: rich(a.feedback).body }) }));
      if (choices.length < 2 || !choices.some((c) => c.correct)) return null;
      return { kind: multi ? "multiple" : "single", question: text, choices, feedback };
    }
    if (t === "FILL_IN_THE_BLANK") {
      const accepted = answers.map((a) => plainText(a.title)).filter(Boolean);
      return accepted.length ? { kind: "fill-in", question: text, answers: accepted, feedback } : null;
    }
    if (t === "MATCHING") {
      const pairs = answers.filter((a) => plainText(a.title) && plainText(a.matchTitle ?? "")).map((a) => ({ id: id(), prompt: plainText(a.title), match: plainText(a.matchTitle ?? "") }));
      return pairs.length >= 2 ? { kind: "matching", question: text, pairs, feedback } : null;
    }
    return null;
  };

  const convertBlock = (b: RiseBlock): BlockInput[] => {
    const items = b.items ?? [];
    const v = (b.variant ?? "").toLowerCase();
    const fam = (b.family ?? "").toLowerCase();
    const common = { id: id(), style: style(b) };
    const first = items[0];
    const out = (block: Record<string, unknown>) => [{ ...common, ...block } as BlockInput];
    switch (b.type) {
      case "text": {
        if (fam === "impact" || v === "note" || v.startsWith("statement")) {
          if (v.includes("note")) return out({ type: "note", variant: "info", content: { body: rich(first?.paragraph).body || "<p></p>" } });
          const map: Record<string, string> = { "statement a": "bold", "statement b": "rule", "statement c": "band", "statement d": "marker" };
          return out({ type: "statement", variant: map[v] ?? "bold", content: { text: rich(first?.paragraph).body || "<p></p>" } });
        }
        if (v === "table") {
          const t = tableFromHtml(first?.paragraph ?? "", r);
          if (!t) break;
          return out({ type: "table", variant: "default", content: { header: t.header, rows: t.rows.map((cells) => ({ id: id(), cells })) } });
        }
        if (v.includes("column")) return out({ type: "text", variant: "columns", content: { columns: items.slice(0, 4).map((i) => rich(i.paragraph).body) } });
        if (v === "heading" || v === "subheading") {
          const heading = plainText(first?.heading ?? first?.paragraph ?? "");
          return heading ? out({ type: "text", variant: "heading", content: { heading } }) : [];
        }
        const heading = first?.heading ? plainText(first.heading) : undefined;
        const body = rich(first?.paragraph, !heading);
        const h = heading || body.heading;
        if (!h && !body.body) return [];
        return out({ type: "text", variant: h && body.body ? "heading-paragraph" : h ? "heading" : "paragraph", content: { ...(h && { heading: h }), body: body.body } });
      }
      case "statement": {
        if (v.includes("note")) return out({ type: "note", variant: "info", content: { body: rich(first?.paragraph).body } });
        const map: Record<string, string> = { "statement a": "bold", "statement b": "rule", "statement c": "band", "statement d": "marker" };
        return out({ type: "statement", variant: map[v] ?? "bold", content: { text: rich(first?.paragraph).body } });
      }
      case "quote": {
        const variant = v.includes("image") || v.includes("background") ? "on-image" : v.includes("carousel") ? "carousel" : v.endsWith("b") ? "large" : v.endsWith("c") ? "card" : "classic";
        const q = (i: RiseItem) => ({ text: rich(i.paragraph).body, ...(i.title && plainText(i.title) && { name: plainText(i.title) }), ...(media(i.media) && { avatar: media(i.media) }) });
        return out({ type: "quote", variant, content: { ...q(first ?? ({} as RiseItem)), ...(variant === "on-image" && media(first?.media) && { image: media(first?.media) }), ...(variant === "carousel" && { more: items.slice(1, 9).map((i) => ({ id: id(), ...q(i) })) }) } });
      }
      case "list": {
        const variant = v.includes("number") ? "numbered" : v.includes("check") ? "checklist" : "bulleted";
        const li = items.map((i) => ({ id: id(), text: inlineRich(i.paragraph) })).filter((i) => i.text);
        return li.length ? out({ type: "list", variant, content: { items: li } }) : [];
      }
      case "image": {
        const img = media(first?.media);
        if (!img) break;
        const text = rich(first?.paragraph, true);
        const caption = first?.caption ? plainText(first.caption) : "";
        if (v.includes("aside") || (v.includes("text") && !v.includes("on"))) {
          const side = (b.settings as { imagePosition?: string } | undefined)?.imagePosition === "right" ? "right" : "left";
          return out({ type: "image", variant: "image-text", content: { image: img, imageSide: side, ...(text.heading && { heading: text.heading }), ...(text.body && { body: text.body }), ...(caption && { caption }) } });
        }
        if (v.includes("overlay") || v.includes("text on")) return out({ type: "image", variant: "text-on-image", content: { image: img, ...(text.heading && { heading: text.heading }), ...(text.body && { body: text.body }) } });
        const variant = v.includes("hero") || v.includes("banner") || v.includes("full") ? "full" : "centered";
        return out({ type: "image", variant, content: { image: img, ...(caption && { caption }) } });
      }
      case "gallery": {
        const g = items.map((i) => ({ id: id(), image: media(i.media), caption: i.caption ? plainText(i.caption) : undefined })).filter((i) => i.image);
        if (!g.length) break;
        const variant = v.includes("carousel") ? "carousel" : v.includes("4") || v.includes("four") ? "grid-4" : v.includes("2") || v.includes("two") ? "grid-2" : "grid-3";
        return out({ type: "gallery", variant, content: { items: g.slice(0, 24) } });
      }
      case "multimedia": {
        const m = (first?.media ?? {}) as { embed?: { src?: string; originalUrl?: string; title?: string }; video?: { key?: string; src?: string; originalUrl?: string }; audio?: { key?: string; src?: string }; attachment?: { key?: string; src?: string; originalUrl?: string } };
        if (v.includes("embed") || m.embed) {
          const raw = (m.embed?.src ?? m.embed?.originalUrl ?? "").replace(/&amp;/g, "&");
          let url = (/src=["']([^"']+)["']/i.exec(raw)?.[1] ?? raw).trim();
          if (url.startsWith("//")) url = `https:${url}`;
          let provider = "";
          // Rise wraps many embeds in Embedly; the real player address is its src parameter.
          if (/^https:\/\/cdn\.embedly\.com\//i.test(url)) {
            const q = new URL(url).searchParams;
            provider = q.get("display_name") ?? "";
            url = q.get("src") ?? q.get("url") ?? "";
            if (url.startsWith("//")) url = `https:${url}`;
          }
          if (!/^https:\/\//i.test(url)) break;
          const host = new URL(url).hostname;
          const known = /navattic/i.test(host) ? "Interactive demo" : /docs\.google\.com\/forms/i.test(url) ? "Form" : "";
          const title = plainText(first?.title ?? "") || m.embed?.title || known || (provider ? provider.replace(/,? Inc\.?$/, "") : "") || host;
          if (VIDEO_HOST.test(url)) return out({ type: "video", variant: "default", content: { source: "embed", src: url, title } });
          const form = /docs\.google\.com\/forms|forms\.office\.com|typeform\.com/i.test(url);
          return out({ type: "embed", variant: "default", content: { url, title: /wistia/i.test(host) ? `Video (${title})` : title, ...(form ? { aspect: "fixed", height: 900 } : { aspect: "16:9" }) } });
        }
        if (m.video) {
          const src = fileMedia(m.video);
          if (!src) break;
          return out({ type: "video", variant: "default", content: { source: /^https?:/.test(src) && VIDEO_HOST.test(src) ? "embed" : "file", src, title: plainText(first?.title ?? "") || m.video.originalUrl || "Video", ...(first?.caption && { caption: plainText(first.caption) }) } });
        }
        if (m.audio) {
          const src = fileMedia(m.audio);
          if (!src) break;
          return out({ type: "audio", variant: "default", content: { src, title: plainText(first?.title ?? "") || "Audio", ...(first?.caption && { caption: plainText(first.caption) }) } });
        }
        if (m.attachment) {
          const src = fileMedia(m.attachment);
          if (!src) break;
          return out({ type: "attachment", content: { file: { src, name: m.attachment.originalUrl ?? "Download" }, ...(first?.title && { title: plainText(first.title) }) } });
        }
        break;
      }
      case "divider": {
        if (fam === "continue" || v === "continue") {
          const label = plainText(first?.title ?? "") || "Continue";
          // Rise's "complete the block above first" options become requireCompletion.
          const requireCompletion = !!(first as { type?: string } | undefined)?.type;
          return out({ type: "continue", content: { label: label === label.toUpperCase() ? label[0] + label.slice(1).toLowerCase() : label, requireCompletion } });
        }
        const variant = v.includes("number") ? "numbered" : v.includes("spac") ? "spacer" : "line";
        return out({ type: "divider", variant, content: {} });
      }
      case "interactive": {
        if (fam === "buttons" || v.includes("button")) {
          const btns = items.filter((i) => (i as { label?: string }).label).map((i) => {
            const it = i as RiseItem & { label?: string; destination?: string; type?: string };
            const dest = it.destination ?? "";
            const action = dest.startsWith("mailto:") ? { kind: "email", email: dest.slice(7) } : /^https?:/.test(dest) ? { kind: "url", url: dest } : { kind: "url", url: "" };
            return { id: id(), label: plainText(it.label ?? "") || "Open", action };
          });
          if (!btns.length) break;
          const text = rich(first?.description, true);
          // Rise writes the button's title as a bold first line, then a line break and the description.
          const lead = !text.heading && /^<p><strong>([^<]{1,120})<\/strong>(?:<br>)+([\s\S]*)$/.exec(text.body);
          if (lead) {
            text.heading = lead[1]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
            text.body = lead[2]!.startsWith("</p>") ? lead[2]!.slice(4) : `<p>${lead[2]}`;
          }
          return out({ type: "button", variant: btns.length > 1 ? "stack" : "single", content: { ...(text.heading && { heading: text.heading }), ...(text.body && { body: text.body }), items: btns.slice(0, 6) } });
        }
        if (v.includes("labeledgraphic") || v.includes("labeled graphic")) {
          const img = media((b as RiseBlock & { media?: RiseMedia }).media);
          if (!img) break;
          const clamp = (n: number) => Math.min(1, Math.max(0, n));
          const markers = items.map((i) => ({ id: id(), x: clamp(Number((i as { x?: string }).x ?? 50) / 100), y: clamp(Number((i as { y?: string }).y ?? 50) / 100), title: plainText(i.title ?? "") || "Detail", body: rich(i.description).body }));
          return out({ type: "labeled-graphic", variant: "numbered", content: { image: img, markers } });
        }
        const panels = items.map((i) => {
          const m = media(i.media);
          return { id: id(), title: plainText(i.title ?? "") || "Untitled", body: rich(i.description).body || "<p></p>", ...(m && { media: m }) };
        });
        if (v === "accordion") return out({ type: "accordion", content: { items: panels } });
        if (v === "tabs" && panels.length >= 2) return out({ type: "tabs", content: { items: panels } });
        if ((v === "process" || v === "timeline") && panels.length >= 2) return out({ type: "process", variant: v === "timeline" ? "timeline" : "steps", content: { items: panels } });
        if (v.includes("flashcard"))
          return out({ type: "flashcards", variant: v.includes("stack") ? "stack" : "grid", content: { items: items.map((i) => ({ id: id(), front: { text: rich(i.front?.description).body, ...(media(i.front?.media) && { image: media(i.front?.media) }) }, back: { text: rich(i.back?.description).body || "<p></p>" } })) } });
        break;
      }
      case "knowledgeCheck": {
        const q = first && question(first);
        if (!q) break;
        return out({ type: "knowledge-check", content: q });
      }
    }
    r.skip(`${b.type}${b.variant ? ` / ${b.variant}` : ""}`, "No CourseForge equivalent yet");
    return [];
  };

  const lessons: CourseInput["lessons"] = [];
  // A Rise section is a heading row in the lesson list: it becomes the `section` of the next lesson.
  let section: string | undefined;
  const take = () => {
    const s = section;
    section = undefined;
    return s ? { section: s.slice(0, 120) } : {};
  };
  for (const l of data.course.lessons) {
    if (l.type === "section") {
      section = plainText(l.title) || undefined;
      continue;
    }
    if (l.type === "quiz") {
      const s = ((l as RiseLesson & { settings?: Record<string, unknown> }).settings ?? {}) as { passingScore?: number; shuffleAnswerChoices?: boolean; randomizeQuestionOrder?: boolean; retryCount?: number; passToContinue?: boolean; revealAnswers?: string };
      const qs = (l.items ?? []).map((q) => {
        const c = question(q as unknown as RiseItem);
        if (!c) r.skip(`quiz question: ${(q as unknown as RiseItem).type ?? "?"}`, "Question type not converted yet");
        return c && { id: id(), ...c };
      }).filter(Boolean) as Record<string, unknown>[];
      r.converted += qs.length;
      lessons.push({
        id: id(),
        type: "quiz",
        title: plainText(l.title) || "Quiz",
        ...take(),
        ...(l.description && plainText(l.description) && { description: rich(l.description).body }),
        blocks: [],
        quiz: {
          passingScore: Math.round(s.passingScore ?? 80),
          shuffleAnswers: s.shuffleAnswerChoices ?? true,
          shuffleQuestions: s.randomizeQuestionOrder ?? false,
          attempts: s.retryCount === undefined || s.retryCount < 0 ? 0 : Math.min(20, s.retryCount + 1),
          requirePass: !!s.passToContinue,
          reveal: s.revealAnswers === "none" ? "never" : "always",
          questions: qs,
        },
      } as unknown as CourseInput["lessons"][number]);
      continue;
    }
    if (l.type !== "blocks") {
      r.skip(`lesson: ${l.type}`, "Lesson type not supported yet");
      continue;
    }
    const blocks = (l.items ?? []).flatMap(convertBlock);
    r.converted += blocks.length;
    lessons.push({ id: id(), title: plainText(l.title) || "Untitled lesson", ...take(), ...(l.description && plainText(l.description) && { description: rich(l.description).body }), blocks });
  }

  const c = data.course as RiseData["course"] & { color?: string; navigationMode?: string; coverImage?: RiseMedia & { media?: RiseMedia } };
  const t = c.theme ?? {};
  const cover = (t.coverPageType ?? "").toUpperCase();
  const coverImage = media(c.coverImage?.media ?? c.coverImage);
  const course: CourseInput = {
    id: c.id,
    title: plainText(c.title) || "Imported course",
    ...(c.description && plainText(c.description) && { description: rich(c.description).body }),
    cover: { layout: cover.includes("SPLIT") ? "split" : cover.includes("OVERLAY") || cover.includes("FULL") ? "full-bleed" : "split", ...(coverImage && { image: coverImage }), showLessonCount: t.showLessonCount ?? true },
    theme: { preset: "meridian", brand: { primary: t.colorAccent ?? c.color } },
    navigation: { restricted: !!t.navigationRestricted || c.navigationMode === "restricted" },
    lessons: lessons.length ? lessons : [{ id: "empty", title: "Untitled lesson", blocks: [] }],
  } as CourseInput;
  const rep = r.done("rise");
  return { course, report: { converted: rep.converted, skipped: rep.skipped } };
}
