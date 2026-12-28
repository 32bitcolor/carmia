/**
 * Rise 360 import (Phase-0 spike). Reads the course JSON that Rise embeds in
 * every web/SCORM/xAPI export and converts it to a Carmia document,
 * reporting anything it couldn't convert.
 *
 * This reads the user's own exported content for migration (interoperability);
 * it uses no Articulate code.
 */
import { applyRiseSettings } from "./rise-settings.ts";
import type { BlockInput, CODE_LANGUAGES, CourseInput } from "@carmia/schema";
import { headingText, plainText, richText, tableFromHtml } from "./html.ts";
import { makeIds, Report } from "./types.ts";

/* ---------------------------------------------------------------- extract */

const PATTERNS = [
  /deserialize\(\s*"([A-Za-z0-9+/=]+)"\s*\)/, // current exports: __fetchCourse → deserialize("…")
  /courseData\s*=\s*"([A-Za-z0-9+/=]+)"/, // older exports: window.courseData = "…"
  /__resolveJsonp\(\s*"course:[^"]*"\s*,\s*"([A-Za-z0-9+/=]+)"\s*\)/, // localized exports: locales/<id>.js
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
  /** Narration (Rise's block audio): uploaded, recorded or AI-generated. */
  audio?: { key?: string; src?: string; originalUrl?: string; transcript?: string; sourceType?: string; aiAudioSettings?: { voiceName?: string; voice?: string } };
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
  front?: { description?: string; media?: RiseMedia; type?: string };
  back?: { description?: string; media?: RiseMedia; type?: string };
  date?: string;
  [k: string]: unknown;
}
interface RiseBlock {
  id: string;
  type: string;
  /** Training Deck (presentation) slides' speaker notes. The field name isn't confirmed from a real export, so both spellings are read. */
  notes?: string;
  speakerNotes?: string;
  family?: string;
  variant?: string;
  items?: RiseItem[];
  settings?: {
    backgroundType?: string;
    backgroundColor?: string;
    paddingTop?: number;
    paddingBottom?: number;
    entranceAnimation?: boolean;
    imagePosition?: string;
    audioPosition?: string;
    /** Content width: text 52/76/92 (S/M/L), tables likewise, media "0"/"1"/"2". */
    textWidth?: number;
    tableWidth?: number;
    mediaWidth?: string;
    /** Space below the heading: 0.8 (default), 3.2, 5.6. */
    textPadding?: number;
    zoomOnClick?: boolean;
    lineCurve?: string;
  };
}
interface RiseLesson {
  id: string;
  title: string;
  type: string;
  description?: string;
  items?: RiseBlock[];
  /** Rise's per-lesson author (one of course.authors). */
  selectedAuthorId?: string | null;
}
export interface RiseData {
  course: {
    id: string;
    title: string;
    description?: string;
    theme?: RiseTheme;
    coverImage?: RiseMedia;
    lessons: RiseLesson[];
  };
}

export interface ImportReport {
  converted: number;
  skipped: { kind: string; count: number; reason: string }[];
  notes?: string[];
}

/** Rise's course theme (the Theme panel), as exported. */
interface RiseTheme {
  colorAccent?: string;
  coverPageType?: string;
  coverImageAlpha?: number;
  showAuthor?: boolean;
  navigation?: boolean;
  navigationType?: string;
  navigationRestricted?: boolean;
  allowSearch?: boolean;
  markLessonsComplete?: boolean;
  enableVideoPlaybackSpeed?: boolean;
  showNavigationButtons?: boolean;
  buttonNavigationStyle?: string;
  buttonScheme?: string;
  showLessonCount?: boolean;
  animateBlockEntrance?: boolean;
  lessonHeaderStyle?: string;
  lessonHeaderColor?: string | null;
  lessonHeaderSize?: string;
  lessonHeaderImageAlpha?: number;
  lessonHeaderImageColor?: string;
  hideLessonHeaders?: boolean;
  /** Microlearning pacing: STEPPED shows one block per screen. */
  blockNavigationType?: string;
  /**
   * Rise's "Progress Indicator Style". In a course it's the menu's lesson progress: CIRCULAR_FILL,
   * INCOMPLETE_COMPLETE or NONE. In a microlearning (stepped) it's the
   * step indicator: DOTS, NUMBERS or NONE. Missing = the theme default.
   */
  progressIndicatorStyle?: string;
  /** Microlearning cover overlay tone: DARK or LIGHT. */
  coverImageColor?: string;
  hideCoverPage?: boolean;
  showLessonHeaderAuthor?: boolean;
  /** The overlay menu's background picture: wash strength (0–100) and tone (DARK / LIGHT). */
  navigationOverlayImageAlpha?: number;
  navigationOverlayImageColor?: string;
  headingTypefaceId?: string;
  bodyTypefaceId?: string;
  uiTypefaceId?: string;
}
interface RiseFont {
  id: string;
  name: string;
  key: string;
  style?: string;
  weight?: string;
}

/* ---------------------------------------------------------------- convert */

export interface ImportReport {
  converted: number;
  skipped: { kind: string; count: number; reason: string }[];
  notes?: string[];
}

/** Rise wraps rich text in <div data-editor-id> and inline font-size spans; keep the semantic HTML. */
export function cleanHtml(html = ""): string {
  return richText(html, new Report()).body;
}

const SURFACE: Record<string, string> = { LIGHT: "page", GRAY: "subtle", THEME: "brand", THEME_TINT: "brand-tint", DARK: "inverse", BLACK: "inverse" };

/** Rise padding is in 10px units (30px default = 3). */
function spacing(v?: number): "none" | "M" | number {
  // Rise's default (30px) stays the theme's fluid default; anything else is kept exactly.
  if (v === undefined || v === null || v === 3) return "M";
  if (v <= 0) return "none";
  return Math.min(200, Math.round(v * 10));
}

/** Rise's content width (text 52/76/92, media "0"/"1"/"2") → Carmia's column width; the default stays unset. */
function widthFor(s: RiseBlock["settings"]): "narrow" | "wide" | "full" | "text" | undefined {
  const w = s?.textWidth ?? s?.tableWidth;
  if (typeof w === "number") return w < 64 ? "narrow" : w > 84 ? "wide" : undefined;
  if (s?.mediaWidth === "0") return "text";
  if (s?.mediaWidth === "2") return "full";
  return undefined;
}

/**
 * A block's background. Rise stores any color as `backgroundColor` (older exports also had a
 * `backgroundType`). White is the page and Rise's default gray is the subtle surface, so those
 * follow the theme; any other color is kept exactly.
 */
function backgroundFor(settings: RiseBlock["settings"]): { surface: string; background?: string } {
  const t = settings?.backgroundType;
  if (t && t !== "COLOR") return { surface: SURFACE[t] ?? "page" };
  const hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(settings?.backgroundColor ?? "")?.[1]?.toLowerCase();
  if (!hex) return { surface: "page" };
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  if (full === "ffffff") return { surface: "page" };
  if (full === "f5f5f5") return { surface: "subtle" };
  return { surface: "page", background: `#${full}` };
}

interface ConvertOptions {
  /** Prefix for asset paths (Rise exports keep media under `assets/`). */
  assetBase?: string;
}

/**
 * The color more than half of a course's headings were given: it becomes the course's own heading color, and comes off
 * those headings, so a theme or brand kit can change them all. Headings in another color keep it.
 */
function sharedHeadingColor(lessons: { blocks?: BlockInput[] }[]): string | undefined {
  const WHOLE = /^<span style="color: (#[0-9a-f]{6})((?:; [^"]*)?)">((?:(?!<\/?span\b).)*)<\/span>$/;
  const headings = lessons.flatMap((l) => l.blocks ?? []).flatMap((b) => {
    const content = b.type === "text" ? (b.content as { heading?: string } | undefined) : undefined;
    return content?.heading ? [{ content, whole: WHOLE.exec(content.heading) }] : [];
  });
  const count = new Map<string, number>();
  for (const { whole } of headings) if (whole) count.set(whole[1]!, (count.get(whole[1]!) ?? 0) + 1);
  const [color, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!color || !n || n < 2 || n * 2 <= headings.length) return undefined;
  for (const { content, whole } of headings) {
    if (whole?.[1] !== color) continue;
    const rest = whole[2]!.slice(2);
    const words = whole[3]!;
    content.heading = rest ? `<span style="${rest}">${words}</span>` : /<\w/.test(words) ? words : plainText(words);
  }
  return color;
}

const VIDEO_HOST = /(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com)/i;

interface RiseScene {
  id: string;
  title?: string;
  background?: { media?: RiseMedia };
  /** Rise blurs a scene's background unless this is false. */
  blurBackground?: boolean;
  character?: { id?: string; name?: string; poses?: Record<string, { key?: string; src?: string } | undefined> };
  slides?: {
    id: string;
    type?: string;
    title?: string | null;
    description?: string;
    emotion?: string;
    hasCharacter?: boolean;
    /** Narration for this slide. */
    media?: RiseMedia;
    goTo?: string;
    nextSlide?: { scene?: string; slide?: string } | null;
    responses?: { id: string; emotion?: string; description?: string; feedback?: string | null; action?: string; goTo?: string; nextSlide?: { slide?: string } | null }[];
  }[];
}

/**
 * One flashcard side. Rise's side `type` decides what learners see: "description" (the default when it's
 * missing) shows only the text, "image" only a centered image, "fullimage" only the image filling the card.
 * Rise keeps a side's media even when its type hides it (new cards carry a stock picture), so it's dropped.
 */
function flashSide<M>(side: { description?: string; media?: RiseMedia; type?: unknown } | undefined, media: (m?: RiseMedia) => M | undefined, body: (html?: string) => string) {
  const kind = typeof side?.type === "string" ? side.type.toLowerCase() : "description";
  const image = kind === "image" || kind === "fullimage" ? media(side?.media) : undefined;
  const text = side?.description ? body(side.description) : "";
  // An image side keeps its (hidden) text: as the full card's screen-reader caption, or shown if the image is missing.
  if (image) return { display: kind === "fullimage" ? "full" : "image", text: kind === "fullimage" ? text : "", image } as { display: "text" | "image" | "full"; text: string; image?: M };
  return { display: "text", text } as { display: "text" | "image" | "full"; text: string; image?: M };
}

/** Rise's numbered markers (icons "17" to "26" are the digits 1 to 9 and 0). */
const markerDigit = (raw: unknown) => (typeof raw === "string" && /^(1[7-9]|2[0-6])$/.test(raw) ? String((Number(raw) - 16) % 10) : undefined);
const RISE_ARROWS = ["arrow-left", "arrow", "arrow-up", "arrow-down", "arrow-up-left", "arrow-up-right", "arrow-down-left", "arrow-down-right"] as const;

/** Rise marker icon names → Carmia marker icons (unknown ones keep the default). */
function markerIcon(raw: unknown) {
  // Rise stores its marker icons as numbers ("01" plus … "16" arrows).
  const RISE_ICON: Record<string, string> = { "01": "plus", "02": "dot", "03": "info", "04": "question", "05": "check", "06": "close", "07": "heart", "08": "pin" };
  const n = typeof raw === "string" && /^\d{1,2}$/.test(raw) ? raw.padStart(2, "0") : "";
  if (Number(n) >= 9 && Number(n) <= 16) return RISE_ARROWS[Number(n) - 9];
  const k = n ? (RISE_ICON[n] ?? "") : typeof raw === "string" ? raw.toLowerCase() : "";
  const map: Record<string, string> = { plus: "plus", add: "plus", info: "info", information: "info", question: "question", help: "question", check: "check", checkmark: "check", close: "close", x: "close", times: "close", heart: "heart", pin: "pin", location: "pin", star: "star", search: "search", magnify: "search", arrow: "arrow", dot: "dot", circle: "dot", number: "number" };
  return map[k] as "plus" | "info" | "question" | "check" | "close" | "heart" | "pin" | "star" | "search" | "arrow" | "dot" | "number" | undefined;
}

/** Rise statement variants (text family "impact": a–d) → Carmia's matching statement styles. */
const STATEMENT: Record<string, string> = { a: "framed", b: "accent", c: "shaded", d: "shaded-accent" };
/** Rise quote variants a–d → Carmia's matching quote layouts. */
const QUOTE: Record<string, string> = { a: "centered", b: "centered-large", c: "portrait", d: "shaded" };

/** Rise character poses → Carmia expressions. */
/** Rise character poses → Carmia expressions: each pose is its own expression (Carmia falls back to the closest core one). */
const RISE_POSES = ["neutral", "talking", "asking", "thinking", "happy", "worried", "confused", "stressed", "alarmed", "angry", "disappointed", "surprised"];
const EMOTION_FOR: Record<string, string> = Object.fromEntries(RISE_POSES.map((p) => [p, p]));
/** Which Rise poses fill each expression's picture: its own, and for neutral (everything's last fallback) the nearest. */
const POSE_FOR: Record<string, string[]> = { ...Object.fromEntries(RISE_POSES.map((p) => [p, [p]])), neutral: ["neutral", "talking", "asking", "thinking", "happy"] };

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

/** A best guess at a code snippet's language (Rise doesn't store one). */
function guessLanguage(code: string): (typeof CODE_LANGUAGES)[number] {
  const c = code.trim();
  if (/^<!doctype html|^<(html|div|head|body|p|span|section|script)\b/i.test(c)) return "html";
  if (/^<\?xml|^<[a-z][\w:-]*[\s>]/i.test(c)) return "xml";
  if (/^[{[]/.test(c)) { try { JSON.parse(c); return "json"; } catch { /* not JSON */ } }
  if (/^#!\/bin\/(ba)?sh|^\$ /m.test(c)) return "bash";
  if (/^\s*(def |import \w+$|from \w+ import|print\()/m.test(c)) return "python";
  if (/^\s*(SELECT|INSERT|UPDATE|CREATE TABLE)\b/im.test(c)) return "sql";
  if (/\b(Get|Set|New)-\w+/.test(c)) return "powershell";
  if (/^\s*(const|let|function|import .* from|export )/m.test(c)) return /:\s*(string|number|boolean)\b|interface \w+/.test(c) ? "typescript" : "javascript";
  if (/^[.#]?[\w-]+\s*\{[^}]*:[^}]*\}/m.test(c)) return "css";
  return "plaintext";
}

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
      alt: plainText((img as { alt?: string }).alt ?? (img as { altText?: string }).altText ?? ""),
      ...(img.dimensions?.originalWidth && img.dimensions.originalHeight && { width: img.dimensions.originalWidth, height: img.dimensions.originalHeight }),
    };
  };
  /** Where an accordion's or tab's picture sits, when the author moved it. */
  const imageAlign = (m?: RiseMedia) => {
    const x = m?.image as { align?: string; fillWidth?: boolean } | undefined;
    const at = x?.fillWidth ? "full" : x?.align;
    return at === "left" || at === "center" || at === "right" || at === "full" ? { imageAlign: at } : {};
  };
  /** Where a picture or button goes. Rise links to a lesson, or to a block, by its id. */
  const linkTo = (type: unknown, destination: unknown) => {
    const to = typeof destination === "string" ? destination.trim() : "";
    if (to.startsWith("mailto:")) return { kind: "email", email: to.slice(7) };
    if (/^https?:/i.test(to)) return { kind: "url", url: to };
    if (type === "email" && to.includes("@")) return { kind: "email", email: to };
    const lesson = to && (type === "lesson" || type === "block") ? data.course.lessons.find((l) => l.type !== "section" && (to.includes(l.id) || (type === "block" && l.items?.some((b) => to.includes(b.id))))) : undefined;
    return lesson ? { kind: "lesson", lessonId: lessonId(lesson.id) } : undefined;
  };
  const imageLink = (m?: RiseMedia) => {
    const l = (m?.image as { link?: { type?: string; destination?: string } } | undefined)?.link;
    const link = l && linkTo(l.type ?? "url", l.destination);
    return link ? { link } : {};
  };
  /** The lesson's new id, whichever comes first: the lesson, or a link to it. */
  const lessonIds = new Map<string, string>();
  const lessonId = (rise: string) => lessonIds.get(rise) ?? (lessonIds.set(rise, id()), lessonIds.get(rise)!);
  /** A video in an item (an accordion section, a tab, a step, a marker): an upload, or a YouTube or Vimeo link. */
  const itemVideo = (m?: RiseMedia) => {
    const x = m as { video?: { key?: string; src?: string; originalUrl?: string }; embed?: { src?: string; originalUrl?: string; title?: string } } | undefined;
    if (x?.video) {
      const src = fileMedia(x.video);
      return src ? { source: "file", src, title: x.video.originalUrl ?? "Video" } : undefined;
    }
    const raw = (x?.embed?.src ?? x?.embed?.originalUrl ?? "").replace(/&amp;/g, "&");
    const at = /src=["']([^"']+)["']/i.exec(raw)?.[1] ?? raw;
    const inner = /^(?:https:)?\/\/cdn\.embedly\.com\//i.test(at) ? (new URL(at.startsWith("//") ? `https:${at}` : at).searchParams.get("src") ?? "") : at;
    const url = inner.startsWith("//") ? `https:${inner}` : inner;
    return /^https:/i.test(url) && VIDEO_HOST.test(url) ? { source: "embed", src: url, title: x?.embed?.title ?? "Video" } : undefined;
  };
  const fileMedia = (m?: { key?: string; src?: string; originalUrl?: string }) => {
    const file = m?.key ?? m?.src;
    return file ? (/^https?:/.test(file) ? file : base + file) : undefined;
  };

  /** A Rise scenario (scenes of slides; dialogue slides have responses) → one Carmia scenario. */
  const scenario = (riseScenes: RiseScene[], audioPosition?: string) => {
    const slides = riseScenes.flatMap((scene, si) => (scene.slides ?? []).map((slide, j) => ({ scene, si, j, slide, id: id() })));
    if (!slides.length) return null;
    const byRise = new Map(slides.map((x) => [x.slide.id, x.id]));
    const cast = new Map<string, { id: string; name: string; role?: string; images: Record<string, unknown> }>();
    for (const scene of riseScenes) {
      const c = scene.character;
      if (!c || cast.has(c.id ?? c.name ?? "")) continue;
      const images: Record<string, unknown> = {};
      for (const [want, from] of Object.entries(POSE_FOR)) {
        const pose = from.map((f) => c.poses?.[f]).find((p) => p && (p.src || p.key));
        if (pose) images[want] = { src: base + (pose.src ?? pose.key), alt: `${plainText(c.name ?? "") || "Character"} (${want})` };
      }
      cast.set(c.id ?? c.name ?? "", { id: id(), name: plainText(c.name ?? "") || "Character", images });
    }
    const after = (k: number) => slides[k + 1]?.id ?? "end";
    const target = (goTo: string | undefined, next: { slide?: string } | null | undefined, k: number) =>
      goTo === "end" ? "end" : goTo === "slide" && next?.slide ? (byRise.get(next.slide) ?? after(k)) : after(k);
    const scenes = slides.slice(0, 60).map(({ scene, j, slide, id: sid }, k) => {
      const c = scene.character;
      const who = slide.hasCharacter !== false && c ? cast.get(c.id ?? c.name ?? "") : undefined;
      const title = plainText(slide.title ?? "");
      const text = `${title ? `<p><strong>${title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</strong></p>` : ""}${rich(slide.description).body}` || "<p></p>";
      const responses = slide.responses ?? [];
      const said = slide.media?.audio ? narrationOf(slide.media.audio, audioPosition) : undefined;
      const choices = responses.length
        ? responses.slice(0, 4).map((resp) => ({
            id: id(),
            text: plainText(resp.description ?? "") || "Continue",
            ...(resp.feedback && plainText(resp.feedback) && { feedback: rich(resp.feedback).body, ...(who && resp.emotion && EMOTION_FOR[resp.emotion] && { emotion: EMOTION_FOR[resp.emotion] }) }),
            next: resp.action === "tryAgain" ? sid : target(resp.goTo, resp.nextSlide, k),
          }))
        : slide.goTo === "end" || target(slide.goTo, slide.nextSlide, k) === "end"
          ? []
          : [{ id: id(), text: "Continue", next: target(slide.goTo, slide.nextSlide, k) }];
      const bg = media(scene.background?.media);
      return {
        id: sid,
        label: [plainText(scene.title ?? ""), title || `Slide ${j + 1}`].filter(Boolean).join(" · ").slice(0, 80),
        ...(bg && { background: bg }),
        ...(bg && scene.blurBackground === false && { blur: false }),
        ...(who && slide.type === "text" && { speaking: false }),
        ...(said && { narration: said }),
        ...(who && { characterId: who.id, emotion: EMOTION_FOR[slide.emotion ?? ""] ?? "neutral" }),
        text,
        choices: choices.map((ch) => (ch.next !== "end" && !slides.slice(0, 60).some((x) => x.id === ch.next) ? { ...ch, next: "end" } : ch)),
      };
    });
    if (slides.length > 60) r.note("A Rise scenario had more than 60 slides; the first 60 were imported.");
    return { characters: [...cast.values()].slice(0, 8), variables: [], scenes };
  };

  const style = (b: RiseBlock) => ({
    ...(backgroundFor(b.settings) as { surface: "page"; background?: string }),
    paddingTop: spacing(b.settings?.paddingTop),
    paddingBottom: spacing(b.settings?.paddingBottom),
    entrance: (b.settings?.entranceAnimation === false ? "none" : "auto") as "auto",
    ...(widthFor(b.settings) && { width: widthFor(b.settings) }),
    ...(typeof b.settings?.textPadding === "number" && b.settings.textPadding >= 2 && { headingSpacing: (b.settings.textPadding >= 4.5 ? "L" : "M") as "M" | "L" }),
  });

  /**
   * A Rise question. Which answers are right depends on where it lives (Rise's own schema):
   * a knowledge-check block marks each answer `correct` (its question-level `correct` / `corrects` are loose
   * strings, often stale answer text); a quiz question names answer ids in `correct` / `corrects` and its
   * answers carry no flag (any left over are stale).
   */
  const question = (q: RiseItem, where: "block" | "quiz"): Record<string, unknown> | null => {
    const answers = (q.answers ?? []) as (NonNullable<RiseItem["answers"]>[number] & { matchTitle?: string; feedback?: string })[];
    // Rise's feedback types: "CHOICE" (each answer's own feedback), correct / incorrect
    // (feedbackCorrect, feedbackIncorrect), or one message for any response (feedback).
    const ftype = String((q as { feedbackType?: string }).feedbackType ?? "").toUpperCase();
    const hasCI = !!(q.feedbackCorrect || q.feedbackIncorrect);
    const feedbackMode = ftype === "CHOICE" ? "choice" : hasCI || ftype.includes("CORRECT") ? "correctness" : q.feedback && plainText(q.feedback) ? "any" : "correctness";
    const feedback = {
      ...((q.feedbackCorrect || q.feedback) && { correct: rich(q.feedbackCorrect || q.feedback).body }),
      ...((q.feedbackIncorrect || q.feedback) && { incorrect: rich(q.feedbackIncorrect || q.feedback).body }),
      ...(feedbackMode === "any" && q.feedback && { any: rich(q.feedback).body }),
    };
    const text = rich(q.title).body || "<p>Question</p>";
    const t = q.type ?? "";
    if (t === "MULTIPLE_CHOICE" || t === "MULTIPLE_RESPONSE") {
      const multi = t === "MULTIPLE_RESPONSE";
      const listed = (multi ? ((q.corrects as unknown[] | undefined) ?? []) : [q.correct]).filter((x): x is string => typeof x === "string" && !!x);
      const ids = new Set(answers.map((a) => a.id));
      const byId = listed.filter((x) => ids.has(x));
      const flagged = answers.filter((a) => a.correct).map((a) => a.id);
      const byText = answers.filter((a) => listed.some((x) => plainText(x) === plainText(a.title))).map((a) => a.id);
      const order = where === "block" ? [flagged, byId, byText] : [byId, flagged, byText];
      const pick = order.find((x) => x.length) ?? [];
      const corrects = new Set<string>(multi ? pick : pick.slice(0, 1));
      const choices = answers.map((a) => ({ id: id(), text: rich(a.title).body || "<p></p>", correct: corrects.has(a.id), ...(a.feedback && plainText(a.feedback) && { feedback: rich(a.feedback).body }) }));
      if (choices.length < 2 || !choices.some((c) => c.correct)) return null;
      return { kind: multi ? "multiple" : "single", question: text, choices, feedback, feedbackMode };
    }
    if (t === "FILL_IN_THE_BLANK") {
      const accepted = answers.map((a) => plainText(a.title)).filter(Boolean);
      return accepted.length ? { kind: "fill-in", question: text, answers: accepted, feedback, feedbackMode } : null;
    }
    if (t === "MATCHING") {
      const pairs = answers.filter((a) => plainText(a.title) && plainText(a.matchTitle ?? "")).map((a) => ({ id: id(), prompt: plainText(a.title), match: plainText(a.matchTitle ?? "") }));
      return pairs.length >= 2 ? { kind: "matching", question: text, pairs, ...((q as { settings?: { columnBehavior?: string } }).settings?.columnBehavior !== "freezeFirst" && { fixedColumn: "matches" }), feedback, feedbackMode } : null;
    }
    return null;
  };

  /** A Rise item's audio → Carmia narration (Rise transcripts are plain text). */
  const narrationOf = (audio: NonNullable<RiseMedia["audio"]>, position?: string) => {
    const file = audio.key ?? audio.src ?? audio.originalUrl;
    if (!file) return undefined;
    const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const transcript = (audio.transcript ?? "").trim();
    const source = audio.sourceType === "record-audio" ? "record" : audio.sourceType === "ai-audio" ? "ai" : "upload";
    const voice = audio.aiAudioSettings?.voiceName ?? audio.aiAudioSettings?.voice;
    return {
      src: /^https?:/.test(file) ? file : base + file,
      position: (position === "top" ? "top" : "bottom") as "top" | "bottom",
      source: source as "upload" | "record" | "ai",
      ...(transcript && { transcript: transcript.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join("") }),
      ...(source === "ai" && voice && { voice }),
    };
  };
  /** Rise blocks can carry narration on any item: on Carmia's matching items where they take it, else on the block. */
  const ITEM_NARRATION: Record<string, string> = { accordion: "items", tabs: "items", process: "items", "labeled-graphic": "markers" };
  const withNarration = (b: RiseBlock, blocks: BlockInput[]): BlockInput[] => {
    // A Training Deck slide's speaker notes (plain text, paragraphs kept).
    const rawNotes = [b.speakerNotes, b.notes].find((x) => typeof x === "string" && x.replace(/<[^>]*>/g, "").trim());
    if (rawNotes && blocks[0]) {
      const text = rawNotes.replace(/<\/(p|div|li)>\s*/gi, "\n\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();
      (blocks[0] as BlockInput & { notes?: string }).notes = text.slice(0, 5000);
    }
    const audios = (b.items ?? []).map((i) => (i.media?.audio ? narrationOf(i.media.audio, b.settings?.audioPosition) : undefined));
    const count = audios.filter(Boolean).length;
    const out = blocks[0] as (BlockInput & { content?: Record<string, unknown>; narration?: unknown }) | undefined;
    // An audio block's file is its content, not narration.
    if (!count || !out || out.type === "audio") return blocks;
    const key = ITEM_NARRATION[out.type];
    const list = key ? (out.content?.[key] as Record<string, unknown>[] | undefined) : undefined;
    if (list && list.length === audios.length) {
      list.forEach((item, i) => audios[i] && (item.narration = audios[i]));
      return blocks;
    }
    out.narration = audios.find(Boolean);
    if (count > 1) r.note(`A Rise ${b.type}${b.variant ? ` (${b.variant})` : ""} block had narration on ${count} items; Carmia kept the first as the block's narration.`);
    return blocks;
  };

  const convertBlock = (b: RiseBlock): BlockInput[] => {
    const blocks = convert(b);
    for (const x of blocks) applyRiseSettings((b.variant ?? "").toLowerCase(), b.settings as Record<string, unknown> | undefined, (b.items ?? []) as Record<string, unknown>[], x as Parameters<typeof applyRiseSettings>[3]);
    return blocks;
  };
  const convert = (b: RiseBlock): BlockInput[] => {
    const items = b.items ?? [];
    const v = (b.variant ?? "").toLowerCase();
    const fam = (b.family ?? "").toLowerCase();
    const common = { id: id(), style: style(b) };
    const first = items[0];
    const out = (block: Record<string, unknown>) => [{ ...common, ...block } as BlockInput];
    const aligned = (align?: "center" | "end") => (align ? { style: { ...common.style, headingAlign: align } } : {});
    const skip = (): BlockInput[] => {
      r.skip(`${b.type}${b.variant ? ` / ${b.variant}` : ""}`, "No Carmia equivalent yet");
      return [];
    };
    // Rise's carousel gallery is variant "centered".
    const gallery = () => {
      const g = items.map((i) => ({ id: id(), image: media(i.media), ...imageLink(i.media), ...(i.caption && plainText(i.caption) && { caption: plainText(i.caption) }) })).filter((i) => i.image);
      if (!g.length) return skip();
      const variant = v.includes("carousel") || v.includes("centered") ? "carousel" : v.includes("4") || v.includes("four") ? "grid-4" : v.includes("2") || v.includes("two") ? "grid-2" : "grid-3";
      return out({ type: "gallery", variant, content: { items: g.slice(0, 24) } });
    };
    switch (b.type) {
      case "text": {
        if (fam === "impact" || v === "note" || v.startsWith("statement")) {
          // Rise's note is a theme-colored box with an info icon.
          if (v.includes("note")) return out({ type: "note", variant: "accent", content: { body: rich(first?.paragraph).body || "<p></p>" } });
          return out({ type: "statement", variant: STATEMENT[v.replace(/^statement\s*/, "")] ?? "framed", content: { text: rich(first?.paragraph).body || "<p></p>" } });
        }
        if (v === "table") {
          const t = tableFromHtml(first?.paragraph ?? "", r);
          if (!t) break;
          // Rise draws every cell bordered and centered, with the header row in the theme color.
          return out({ type: "table", variant: "bordered", content: { header: t.header, rowHeaders: t.rowHeaders, headerStyle: "brand", align: "center", rows: t.rows.map((cells) => ({ id: id(), cells })) } });
        }
        if (v.includes("column")) return out({ type: "text", variant: "columns", content: { columns: items.slice(0, 4).map((i) => rich(i.paragraph).body), ...((b.settings as { images?: boolean } | undefined)?.images === true && { columnImages: items.slice(0, 4).map((i) => { const image = media(i.media); return image ? { image } : {}; }) }) } });
        if (v === "heading" || v === "subheading") {
          const heading = headingText(first?.heading ?? first?.paragraph ?? "", r);
          return heading.text ? out({ type: "text", variant: v === "subheading" ? "subheading" : "heading", ...aligned(heading.align), content: { heading: heading.text } }) : [];
        }
        // A plain paragraph can still hold the heading it had before its author changed the block's type. Rise never
        // shows it.
        const headed = v !== "paragraph" && first?.heading ? headingText(first.heading, r) : undefined;
        const heading = headed?.text;
        const body = rich(first?.paragraph, !heading);
        const h = heading || body.heading;
        if (!h && !body.body) return [];
        // Rise's "Paragraph with subheading" keeps its smaller heading.
        const sub = v.includes("subheading");
        return out({ type: "text", variant: h && body.body ? (sub ? "subheading-paragraph" : "heading-paragraph") : h ? (sub ? "subheading" : "heading") : "paragraph", ...aligned(headed?.align), content: { ...(h && { heading: h }), body: body.body } });
      }
      case "statement": {
        if (v.includes("note")) return out({ type: "note", variant: "accent", content: { body: rich(first?.paragraph).body } });
        return out({ type: "statement", variant: STATEMENT[v.replace(/^statement\s*/, "")] ?? "framed", content: { text: rich(first?.paragraph).body } });
      }
      case "quote": {
        const variant = v.includes("image") || v.includes("background") ? "on-image" : v.includes("carousel") ? "carousel" : (QUOTE[v.replace(/^quote\s*/, "")] ?? "centered");
        // Rise's "avatar" setting off hides every photo (its stock avatar stays in the data).
        const showAvatar = (b.settings as { avatar?: boolean } | undefined)?.avatar !== false;
        // Rise keeps the attribution in `name` and the pictures in `avatar` / `background` (older exports: `title` / `media`).
        type QuoteItem = RiseItem & { name?: string; avatar?: { media?: RiseMedia }; background?: { media?: RiseMedia } };
        const q = (i: QuoteItem) => {
          const name = plainText(i.name ?? i.title ?? "").replace(/^[-–—]\s*/, "");
          const avatar = showAvatar ? (media(i.avatar?.media) ?? (variant !== "on-image" ? media(i.media) : undefined)) : undefined;
          return { text: rich(i.paragraph).body || "<p></p>", ...(name && { name }), ...(avatar && { avatar }) };
        };
        const f = (first ?? {}) as QuoteItem;
        // "Stacked" shows every quote, one under another: one quote block each.
        if (v === "stacked") return items.map((i, k) => ({ ...common, ...(k > 0 && { id: id() }), type: "quote", variant: "centered", content: q(i as QuoteItem) }) as BlockInput);
        const bg = media(f.background?.media) ?? media(f.media);
        return out({ type: "quote", variant, content: { ...q(f), ...(variant === "on-image" && bg && { image: bg }), ...(variant === "carousel" && { more: items.slice(1, 9).map((i) => ({ id: id(), ...q(i as QuoteItem) })) }) } });
      }
      case "list": {
        const variant = v.includes("number") ? "numbered" : v.includes("check") ? "checklist" : "bulleted";
        const li = items.map((i) => ({ id: id(), text: inlineRich(i.paragraph) })).filter((i) => i.text);
        return li.length ? out({ type: "list", variant, content: { items: li } }) : [];
      }
      case "image": {
        if (fam === "gallery") return gallery();
        const img = media(first?.media);
        if (!img) break;
        const caption = first?.caption ? plainText(first.caption) : "";
        // Rise keeps text-on-image's words in the caption field (paragraph in older exports).
        if (v.includes("overlay") || v.includes("text on")) {
          const over = rich(first?.paragraph || first?.caption).body;
          const wash = Number((b.settings as { opacity?: unknown } | undefined)?.opacity);
          return out({ type: "image", variant: "text-on-image", content: { image: img, textAlign: "start", ...(Number.isFinite(wash) && { overlay: Math.min(0.9, Math.max(0, wash)) }), ...(over && { body: over }) } });
        }
        // Rise shows image-and-text's words as written (a bold first line stays a bold line).
        const text = rich(first?.paragraph, true);
        if (v.includes("aside") || v.includes("text")) {
          const st = b.settings as { imagePosition?: string; imageSize?: string } | undefined;
          const side = st?.imagePosition === "right" ? "right" : "left";
          const size = st?.imageSize === "small" || st?.imageSize === "large" ? st.imageSize : "medium";
          return out({ type: "image", variant: "image-text", content: { image: img, imageSide: side, imageSize: size, zoom: b.settings?.zoomOnClick !== false, ...imageLink(first?.media), ...(text.heading && { heading: text.heading }), ...(text.body && { body: text.body }), ...(caption && { caption }) } });
        }
        // Rise's "Image centered" is variant "hero"; "Banner" is a short full-width strip.
        const variant = v.includes("banner") ? "banner" : v.includes("full") ? "full" : "centered";
        // Rise never enlarges a centered picture: one smaller than its column sits in the middle at its own size.
        const column = b.settings?.mediaWidth === "2" ? 1200 : 760;
        const small = variant === "centered" && !!img.width && img.width < column;
        return out({ type: "image", variant, content: { image: img, ...(small && { actualSize: true }), zoom: b.settings?.zoomOnClick !== false, ...imageLink(first?.media), ...(caption && { caption }) } });
      }
      case "gallery":
        return gallery();
      case "multimedia": {
        const m = (first?.media ?? {}) as { embed?: { src?: string; originalUrl?: string; title?: string; description?: string }; video?: { key?: string; src?: string; originalUrl?: string }; audio?: { key?: string; src?: string }; attachment?: { key?: string; src?: string; originalUrl?: string } };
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
          // Rise shows an embed's title and description under it (its "metadata"), unless turned off.
          const meta = (b.settings as { showMetaData?: boolean } | undefined)?.showMetaData !== false;
          const about = meta ? [plainText(m.embed?.title ?? ""), plainText(m.embed?.description ?? "")].filter(Boolean).join(". ").slice(0, 600) : "";
          if (VIDEO_HOST.test(url)) return out({ type: "video", variant: "default", content: { source: "embed", src: url, title, ...(about && { caption: about }) } });
          const form = /docs\.google\.com\/forms|forms\.office\.com|typeform\.com/i.test(url);
          return out({ type: "embed", variant: "default", content: { url, title: /wistia/i.test(host) ? `Video (${title})` : title, ...(form ? { aspect: "fixed", height: 900 } : { aspect: "16:9" }), ...(about && !form && { caption: about }), ...((b.settings as { showBorder?: boolean } | undefined)?.showBorder === false && { border: false }) } });
        }
        if (v === "code" || typeof (first as { code?: unknown } | undefined)?.code === "string") {
          const code = decode(String((first as { code?: string }).code ?? "")).slice(0, 50_000);
          if (!code.trim()) break;
          const caption = plainText(first?.caption ?? "");
          return out({ type: "code-snippet", variant: "default", content: { code, language: guessLanguage(code), ...(caption && { caption }) } });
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
          if (!src) {
            r.skip("empty attachment", "The Rise block had no file attached");
            return [];
          }
          return out({ type: "attachment", content: { file: { src, name: m.attachment.originalUrl ?? "Download" }, ...(first?.title && { title: plainText(first.title) }) } });
        }
        break;
      }
      case "divider": {
        if (fam === "continue" || v === "continue") {
          const label = plainText(first?.title ?? "") || "Continue";
          // Rise's "complete the block above first" options become requireCompletion.
          const requireCompletion = !!(first as { type?: string } | undefined)?.type;
          // Rise's own locked hint, worded by the author (Carmia's default otherwise).
          const hint = requireCompletion ? plainText((first as { completeHint?: string } | undefined)?.completeHint ?? "") : "";
          return out({ type: "continue", content: { label: label === label.toUpperCase() ? label[0] + label.slice(1).toLowerCase() : label, requireCompletion, ...(hint && { hint }) } });
        }
        const variant = v.includes("number") ? "numbered" : v.includes("spac") ? "spacer" : "line";
        return out({ type: "divider", variant, content: {} });
      }
      case "interactive": {
        if (v === "sorting") {
          const piles = ((b as RiseBlock & { piles?: { id: number | string; title?: string }[] }).piles ?? []).map((p) => ({ rise: String(p.id), id: id(), title: plainText(p.title ?? "") || "Category" }));
          const cards = items
            .map((i) => ({ i, pile: piles.find((p) => p.rise === String((i as { pileId?: unknown }).pileId)) }))
            .filter((x) => x.pile)
            .map(({ i, pile }) => ({ id: id(), text: plainText(i.title ?? i.description ?? "") || "Item", categoryId: pile!.id }));
          if (piles.length < 2 || cards.length < 2) break;
          return out({ type: "sorting", variant: "default", content: { categories: piles.slice(0, 12).map(({ id: cid, title }) => ({ id: cid, title })), items: cards.slice(0, 30), feedback: {} } });
        }
        if (v === "scenario") {
          const sc = scenario(items as unknown as RiseScene[], b.settings?.audioPosition);
          if (!sc) break;
          // The start card (title, text, image, button) and the chat style. Rise's field names for these
          // haven't been seen in a real export yet, so the likely spellings are all accepted.
          type Card = { title?: string; heading?: string; description?: string; buttonText?: string; startButtonText?: string; buttonLabel?: string; media?: RiseMedia; image?: RiseMedia };
          const bx = b as RiseBlock & { startCard?: Card; settings?: Record<string, unknown> & { startCard?: Card } };
          const card = bx.startCard ?? bx.settings?.startCard;
          const cardImage = card && media(card.media ?? card.image);
          const heading = card && plainText(card.title ?? card.heading ?? "");
          const intro = card && {
            ...(heading && { heading }),
            ...(card.description && plainText(card.description) && { body: rich(card.description).body }),
            ...(cardImage && { image: cardImage }),
            ...(plainText(card.buttonText ?? card.startButtonText ?? card.buttonLabel ?? "") && { startLabel: plainText(card.buttonText ?? card.startButtonText ?? card.buttonLabel ?? "") }),
          };
          const styleName = [bx.settings?.layout, bx.settings?.style, bx.settings?.scenarioStyle, bx.settings?.displayStyle].filter((x) => typeof x === "string").join(" ").toLowerCase();
          return out({ type: "scenario", variant: styleName.includes("chat") ? "chat" : "default", content: { ...sc, ...(intro && { intro }) } });
        }
        if (fam === "buttons" || v.includes("button")) {
          const btns = items.filter((i) => (i as { label?: string }).label).map((i) => {
            const it = i as RiseItem & { label?: string; destination?: string; type?: string };
            const dest = it.destination ?? "";
            const action = linkTo(it.type, dest) ?? { kind: "url", url: "" };
            return { id: id(), label: plainText(it.label ?? "") || "Open", action };
          });
          if (!btns.length) break;
          // Rise writes each button's title as a bold first line (its own paragraph, or a line break), then the description.
          const describe = (html?: string) => {
            const text = rich(html, true);
            const lead = !text.heading && /^<p>(?:<span[^>]*>)?<strong>([^<]{1,120})<\/strong>(?:<\/span>)?(?:<br>)*([\s\S]*)$/.exec(text.body);
            if (lead) {
              text.heading = lead[1]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
              text.body = lead[2]!.startsWith("</p>") ? lead[2]!.slice(4) : `<p>${lead[2]}`;
            }
            return { ...(text.heading && { heading: text.heading }), ...(text.body && plainText(text.body) && { body: text.body }) };
          };
          const withText = items.filter((i) => (i as { label?: string }).label);
          // A Rise button stack is one row per button, each with its own title and description.
          if (btns.length > 1) return out({ type: "button", variant: "list", content: { items: btns.slice(0, 6).map((x, k) => ({ ...x, ...describe(withText[k]?.description) })) } });
          return out({ type: "button", variant: "single", content: { ...describe(first?.description), items: btns } });
        }
        if (v.includes("labeledgraphic") || v.includes("labeled graphic")) {
          const img = media((b as RiseBlock & { media?: RiseMedia }).media);
          if (!img) break;
          const clamp = (n: number) => Math.min(1, Math.max(0, n));
          const markers = items.map((i) => {
            const m = media(i.media);
            const clip = itemVideo(i.media);
            const icon = markerIcon((i as { icon?: unknown }).icon);
            const digit = markerDigit((i as { icon?: unknown }).icon);
            const side = (i as { cardPosition?: unknown }).cardPosition;
            return { id: id(), x: clamp(Number((i as { x?: string }).x ?? 50) / 100), y: clamp(Number((i as { y?: string }).y ?? 50) / 100), title: plainText(i.title ?? "") || "Detail", body: rich(i.description).body, ...(m && { media: m }), ...(clip && { video: clip }), ...(icon && { icon }), ...(digit && { mark: digit }), ...((side === "left" || side === "right") && { side }) };
          });
          return out({ type: "labeled-graphic", variant: "numbered", content: { image: img, markers, zoom: b.settings?.zoomOnClick !== false } });
        }
        // Rise's process has an intro card first and a summary card last, wherever they sit in the data.
        const rank = (i: RiseItem) => ((i as { type?: string }).type === "intro" ? 0 : (i as { type?: string }).type === "summary" ? 2 : 1);
        const ordered = v === "process" ? [...items].sort((a, b) => rank(a) - rank(b)) : items;
        const panels = ordered.map((i) => {
          const m = media(i.media);
          const clip = itemVideo(i.media);
          const date = typeof i.date === "string" ? plainText(i.date).slice(0, 80) : "";
          return { id: id(), title: plainText(i.title ?? "") || "Untitled", body: rich(i.description).body || "<p></p>", ...(m && { media: m, ...((v === "accordion" || v === "tabs") && imageAlign(i.media)) }), ...(clip && { video: clip }), ...(date && { date }) };
        });
        const zoom = b.settings?.zoomOnClick !== false;
        if (v === "accordion") return out({ type: "accordion", variant: "cards", content: { items: panels, zoom } });
        if (v === "tabs" && panels.length >= 2) return out({ type: "tabs", content: { items: panels, zoom } });
        if ((v === "process" || v === "timeline") && panels.length >= 2) return out({ type: "process", variant: v === "timeline" ? "timeline" : "slides", content: { items: panels, zoom } });
        if (v.includes("flashcard") || fam === "flashcard")
          return out({
            type: "flashcards",
            variant: v.includes("stack") ? "stack" : "grid",
            content: { items: items.map((i) => ({ id: id(), front: flashSide(i.front, media, (h) => rich(h).body), back: flashSide(i.back, media, (h) => rich(h).body) })) },
          });
        break;
      }
      case "chart": {
        const rows = items.map((i) => ({ label: plainText(String(i.type ?? i.title ?? "")) || "Item", value: Number(String((i as { value?: unknown }).value ?? "").replace(/[^\d.-]/g, "")) || 0, color: String((i as { color?: unknown }).color ?? "") })).slice(0, 24);
        // Rise colors each pie slice; bars and lines are drawn in one color (settings.chartColor, else the theme's).
        const colors = v === "pie" && rows.every((x) => /^#[0-9a-f]{6}$/i.test(x.color)) ? rows.map((x) => x.color.toLowerCase()) : undefined;
        const one = (b.settings as { chartColor?: string } | undefined)?.chartColor;
        const seriesColor = v !== "pie" && typeof one === "string" && /^#[0-9a-f]{6}$/i.test(one) ? one.toLowerCase() : undefined;
        if (!rows.length) break;
        const bb = b as RiseBlock & { title?: string; itemsLabel?: string; valuesLabel?: string };
        const title = plainText(bb.title ?? "");
        // Rise's bar chart draws vertical bars (Carmia "column").
        const variant = v === "line" ? "line" : v === "pie" ? "pie" : "column";
        return out({ type: "chart", variant, content: { ...(title && { title }), labels: rows.map((x) => x.label), ...(plainText(bb.itemsLabel ?? "") && { categoryLabel: plainText(bb.itemsLabel ?? "").slice(0, 80) }), ...(plainText(bb.valuesLabel ?? "") && { valueLabel: plainText(bb.valuesLabel ?? "").slice(0, 80) }), ...(v === "pie" && (b.settings as { valueType?: string } | undefined)?.valueType === "numeric" && { sliceValues: "number" }), series: [{ id: id(), name: plainText(bb.valuesLabel ?? "") || "Value", values: rows.map((x) => x.value), ...(seriesColor && { color: seriesColor }) }], ...(colors && { colors }), ...(b.settings?.lineCurve === "natural" && { curve: "smooth" }) } });
      }
      case "html": {
        const html = String((first as { srcdoc?: string } | undefined)?.srcdoc ?? "");
        if (!html.trim()) {
          r.skip("empty code block", "The Rise code block had no code in it");
          return [];
        }
        return out({ type: "code-block", variant: "default", content: { title: "Interactive activity", html: html.slice(0, 200_000), css: "", js: "", height: 400 } });
      }
      case "survey": {
        // Rise's survey block: LINEAR_SCALE, RATING (sentiment faces), MULTIPLE_CHOICE, MULTIPLE_RESPONSE,
        // SHORT_RESPONSE and LONG_RESPONSE (checked against a real Rise export, 2026-12).
        type RiseSurveyItem = RiseItem & { question?: string; questionType?: string; scaleMax?: number; startLabel?: string; endLabel?: string; isRequired?: boolean; labels?: string[]; choices?: { id?: string; title?: string }[] };
        const KIND: Record<string, "scale" | "sentiment" | "choice" | "multi" | "short" | "long"> = {
          LINEAR_SCALE: "scale",
          RATING: "sentiment",
          SENTIMENT: "sentiment",
          MULTIPLE_CHOICE: "choice",
          MULTIPLE_RESPONSE: "multi",
          SHORT_RESPONSE: "short",
          LONG_RESPONSE: "long",
        };
        const questions = items.flatMap((i) => {
          const it = i as RiseSurveyItem;
          const kind = KIND[(it.questionType ?? "").toUpperCase()];
          if (!kind) {
            r.skip(`survey question: ${it.questionType ?? "?"}`, "Survey question type not converted yet");
            return [];
          }
          const prompt = rich(it.question || it.title || "").body || "<p>Your answer</p>";
          const q: Record<string, unknown> = { id: id(), kind, prompt, required: !!it.isRequired };
          if (kind === "scale") {
            q.points = Math.min(10, Math.max(2, Math.round(it.scaleMax ?? 5)));
            const low = plainText(it.startLabel ?? "").slice(0, 60);
            const high = plainText(it.endLabel ?? "").slice(0, 60);
            if (low) q.lowLabel = low;
            if (high) q.highLabel = high;
          }
          if (kind === "sentiment") {
            const labels = (it.labels ?? []).map((l) => plainText(String(l)).slice(0, 60)).slice(0, 5);
            q.faces = Math.min(5, Math.max(2, labels.length || 5));
            if (labels.some(Boolean)) q.labels = labels;
          }
          if (kind === "choice" || kind === "multi") {
            const choices = (it.choices ?? []).map((c) => ({ id: id(), text: plainText(c.title ?? "").slice(0, 300) })).filter((c) => c.text).slice(0, 20);
            if (!choices.length) {
              r.skip("survey question: no choices", "A choice question with no options");
              return [];
            }
            q.choices = choices;
          }
          return [q];
        });
        if (!questions.length) break;
        const title = plainText((b as RiseBlock & { title?: string }).title ?? "");
        return out({ type: "survey", content: { ...(title && { title }), questions: questions.slice(0, 30) } } as BlockInput);
      }
      case "knowledgeCheck": {
        const q = first && question(first, "block");
        if (!q) break;
        return out({ type: "knowledge-check", content: q });
      }
    }
    return skip();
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
      const s = ((l as RiseLesson & { settings?: Record<string, unknown> }).settings ?? {}) as {
        passingScore?: number;
        shuffleAnswerChoices?: boolean;
        randomizeQuestionOrder?: boolean;
        retryCount?: number;
        passToContinue?: boolean;
        revealAnswers?: string;
        asLesson?: boolean;
        continueType?: string;
        correctAnswerColor?: string;
        incorrectAnswerColor?: string;
      };
      const hex = (c: unknown) => (typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : undefined);
      const qs = (l.items ?? []).map((q) => {
        const c = question(q as unknown as RiseItem, "quiz");
        if (!c) r.skip(`quiz question: ${(q as unknown as RiseItem).type ?? "?"}`, "Question type not converted yet");
        return c && { id: id(), ...c };
      }).filter(Boolean) as Record<string, unknown>[];
      r.converted += qs.length;
      lessons.push({
        id: lessonId(l.id),
        type: "quiz",
        title: plainText(l.title) || "Quiz",
        ...take(),
        ...(l.description && plainText(l.description) && { description: rich(l.description).body }),
        ...(l.selectedAuthorId && { authorId: String(l.selectedAuthorId) }),
        blocks: [],
        quiz: {
          passingScore: Math.round(s.passingScore ?? 80),
          shuffleAnswers: s.shuffleAnswerChoices ?? true,
          shuffleQuestions: s.randomizeQuestionOrder ?? false,
          attempts: s.retryCount === undefined || s.retryCount < 0 ? 0 : Math.min(20, s.retryCount + 1),
          requirePass: !!s.passToContinue,
          reveal: s.revealAnswers === "none" ? "never" : "always",
          answerReveal: s.revealAnswers === "selected" || s.revealAnswers === "incorrect" ? "selected" : s.revealAnswers === "none" ? "none" : "all",
          countInLessons: s.asLesson !== false,
          // Rise's default is the standard next-lesson bar; "continue" is its Continue-button style.
          continueStyle: s.continueType === "continue" ? "button" : "next-lesson",
          colors: { ...(hex(s.correctAnswerColor) && { correct: hex(s.correctAnswerColor) }), ...(hex(s.incorrectAnswerColor) && { incorrect: hex(s.incorrectAnswerColor) }) },
          questions: qs,
        },
      } as unknown as CourseInput["lessons"][number]);
      continue;
    }
    if (l.type !== "blocks") {
      r.skip(`lesson: ${l.type}`, "Lesson type not supported yet");
      continue;
    }
    const blocks = (l.items ?? []).flatMap((b) => withNarration(b, convertBlock(b)));
    r.converted += blocks.length;
    lessons.push({ id: lessonId(l.id), title: plainText(l.title) || "Untitled lesson", ...take(), ...(l.description && plainText(l.description) && { description: rich(l.description).body }), ...(l.selectedAuthorId && { authorId: String(l.selectedAuthorId) }), blocks });
  }

  const c = data.course as RiseData["course"] & {
    color?: string;
    navigationMode?: string;
    coverImage?: RiseMedia & { media?: RiseMedia };
    /** The cover logo: media.image, drawn at its width × scalar (1 Small, 1.5 Medium, 2 Large). */
    media?: { image?: NonNullable<RiseMedia["image"]> & { scalar?: number | string } };
    lessonHeaderImage?: RiseMedia & { media?: RiseMedia };
    authors?: { id?: string; authorName?: string; avatar?: string }[];
    navigationOverlayImage?: RiseMedia & { media?: RiseMedia };
    /** null or "course" for a course; "microlearning" for Rise's one-page microlearning. */
    type?: string | null;
    headingTypefaceId?: string;
    bodyTypefaceId?: string;
    uiTypefaceId?: string;
  };
  const t = c.theme ?? {};
  const coverImage = media(c.coverImage?.media ?? c.coverImage);
  const coverLogo = c.media?.image?.key ? media({ image: c.media.image } as RiseMedia) : undefined;
  // Rise's Small is its default.
  const logoSize = (s: unknown) => (Number(s) >= 2 ? "L" : Number(s) >= 1.5 ? "M" : "S");

  // Cover: Rise names layouts by where the text goes ("Split left image" has the text on the left).
  const cover = (t.coverPageType ?? "").toUpperCase();
  const overlay = cover.includes("OVERLAY");
  const layout = cover.includes("TWO") || cover.includes("THIRD") ? "two-thirds" : cover.includes("SPLIT") ? "split" : overlay ? "full-bleed" : cover.includes("CENTER") || cover === "LEFT" ? "minimal" : "split";
  const coverOut = {
    layout,
    ...((layout === "split" || layout === "two-thirds") && { imageSide: cover.includes("RIGHT") ? "left" : "right" }),
    ...((layout === "full-bleed" || layout === "minimal") && { align: cover.includes("CENTER") ? "center" : "start" }),
    ...(overlay && typeof t.coverImageAlpha === "number" && { overlay: { tone: "dark", opacity: Math.min(1, Math.max(0, t.coverImageAlpha / 100)) } }),
    ...(coverImage && { image: coverImage }),
    ...(coverLogo && { logo: { ...coverLogo, alt: coverLogo.alt || c.title || "" }, logoSize: logoSize(c.media?.image?.scalar ?? (t as { logoScalar?: number }).logoScalar) }),
    showLessonCount: t.showLessonCount ?? true,
    showAuthor: !!t.showAuthor,
  };

  // Navigation.
  const navType = (t.navigationType ?? "").toUpperCase();
  const SCHEME: Record<string, string> = { LIGHT: "subtle", DARK: "inverse", TINT: "brand-tint", ACCENT: "brand" };
  const navigation = {
    type: t.navigation === false ? "none" : navType === "COMPACT" ? "compact" : navType === "OVERLAY" ? "overlay" : "sidebar",
    restricted: !!t.navigationRestricted || c.navigationMode === "restricted",
    search: t.allowSearch ?? true,
    learnerMarkComplete: !!t.markLessonsComplete,
    videoSpeed: t.enableVideoPlaybackSpeed ?? true,
    blocks: (t.blockNavigationType ?? "").toUpperCase() === "STEPPED" ? "step" : "scroll",
    ...(() => {
      // One Rise field, two meanings (see progressIndicatorStyle): the step indicator for one-page stepped
      // microlearning, the menu's lesson progress for a course.
      const style = (t.progressIndicatorStyle ?? "").toUpperCase();
      if (c.type === "microlearning") return { stepIndicator: ({ NUMBERS: "numbers", NONE: "none" } as Record<string, string>)[style] ?? "dots" };
      const progressStyle = ({ CIRCULAR_FILL: "ring", INCOMPLETE_COMPLETE: "check", NONE: "none" } as Record<string, string>)[style];
      return {
        stepIndicator: ({ NUMBERS: "numbers" } as Record<string, string>)[style] ?? "dots",
        ...(progressStyle && { progressStyle }),
      };
    })(),
    lessonButtons: {
      show: t.showNavigationButtons ?? true,
      style: (t.buttonNavigationStyle ?? "FULL").toUpperCase() === "FULL" ? "bar" : "card",
      surface: SCHEME[(t.buttonScheme ?? "LIGHT").toUpperCase()] ?? "subtle",
    },
    ...(() => {
      // The overlay menu's background picture, under its wash (never below 75%, so the menu stays readable).
      const img = media(c.navigationOverlayImage?.media ?? c.navigationOverlayImage);
      if (!img) return {};
      const alpha = typeof t.navigationOverlayImageAlpha === "number" ? (t.navigationOverlayImageAlpha > 1 ? t.navigationOverlayImageAlpha / 100 : t.navigationOverlayImageAlpha) : 0.88;
      return { overlayImage: { ...img, decorative: true }, overlayWash: { tone: (t.navigationOverlayImageColor ?? "DARK").toUpperCase() === "LIGHT" ? "light" : "dark", opacity: Math.min(1, Math.max(0.75, alpha)) } };
    })(),
  };

  // Lesson headers.
  const HEADER: Record<string, string> = { LIGHT: "page", GRAY: "subtle", TINT: "brand-tint", ACCENT: "brand", THEME: "brand", DARK: "inverse", BLACK: "black", COLOR: "custom", CUSTOM: "custom", IMAGE: "image" };
  const headerImage = media(c.lessonHeaderImage?.media ?? c.lessonHeaderImage);
  let headerSurface = HEADER[(t.lessonHeaderStyle ?? "LIGHT").toUpperCase()] ?? "page";
  const headerColor = /^#[0-9a-f]{6}$/i.test(t.lessonHeaderColor ?? "") ? t.lessonHeaderColor!.toLowerCase() : undefined;
  if (headerSurface === "custom" && !headerColor) headerSurface = "page";
  if (headerSurface === "image" && !headerImage) headerSurface = "page";
  const lessonHeader = {
    show: !t.hideLessonHeaders,
    surface: headerSurface,
    ...(headerSurface === "custom" && { color: headerColor }),
    ...(headerSurface === "image" && { image: { ...headerImage!, decorative: true } }),
    ...(headerSurface === "image" && { overlay: { tone: (t.lessonHeaderImageColor ?? "DARK").toUpperCase() === "LIGHT" ? "light" : "dark", opacity: t.lessonHeaderImageAlpha ?? 0.6 } }),
    size: ({ SMALL: "S", MEDIUM: "M", LARGE: "L" } as Record<string, string>)[(t.lessonHeaderSize ?? "MEDIUM").toUpperCase()] ?? "M",
    showLessonCount: t.showLessonCount ?? true,
    showAuthor: !!t.showLessonHeaderAuthor,
  };

  // Author (name and photo) for the cover and lesson headers.
  // Rise can list several authors: the first is the main author, the rest are more authors, and a lesson
  // can name one of them (its id maps to "main" or the author's id here).
  const people = (c.authors ?? []).filter((x) => x.authorName?.trim());
  const person = (x: (typeof people)[number]) => ({ name: x.authorName!, ...(x.avatar && { avatar: { src: base + x.avatar, alt: "", decorative: true } }) });
  const author = people[0] ? person(people[0]) : undefined;
  const authorIds = new Map<string, string>();
  const authors = people.slice(1, 13).map((x, i) => {
    const aid = (x.id && /^[\w-]{1,64}$/.test(x.id) ? x.id : "") || `author-${i + 2}`;
    if (x.id) authorIds.set(x.id, aid);
    return { id: aid, ...person(x) };
  });
  if (people[0]?.id) authorIds.set(people[0].id, "main");
  for (const l of lessons as { authorId?: string }[]) {
    if (!l.authorId) continue;
    const mapped = authorIds.get(l.authorId);
    if (mapped) l.authorId = mapped;
    else delete l.authorId;
  }

  // Fonts: Rise exports its font files (lib/fonts/…) with a list saying which file is which.
  const fontList = (data as { fonts?: RiseFont[] }).fonts ?? [];
  const typeface = (fid?: string) => (fid ? fontList.filter((f) => f.id === fid && f.key && f.name) : []);
  const heading = typeface(t.headingTypefaceId ?? c.headingTypefaceId);
  const body = typeface(t.bodyTypefaceId ?? c.bodyTypefaceId);
  const ui = typeface(t.uiTypefaceId ?? c.uiTypefaceId);
  const faces = [...heading, ...body, ...ui]
    .filter((f, i, all) => all.findIndex((x) => x.key === f.key) === i)
    .slice(0, 24)
    .map((f) => ({ family: f.name, src: `${base}lib/fonts/${f.key}`, weight: /^\d{3}$/.test(f.weight ?? "") ? f.weight! : "400", style: f.style === "italic" ? "italic" : "normal" }));
  const headingColor = sharedHeadingColor(lessons as { blocks?: BlockInput[] }[]);
  if (headingColor) r.note(`Most headings were ${headingColor}, so that's now the course's heading color. Change it in Theme, under Colors, or in a brand kit.`);
  const brand = {
    primary: t.colorAccent ?? c.color,
    ...(headingColor && { headingColor }),
    // Rise's grays are pure grays (page #f5f5f5, text black): don't tint them toward the brand.
    neutral: "#808080",
    ...(heading[0] && { headingFont: heading[0].name }),
    ...(body[0] && { bodyFont: body[0].name }),
    ...(ui[0] && ui[0].name !== body[0]?.name && { uiFont: ui[0].name }),
  };

  // A microlearning's cover is the top of its one page: Image (with a wash), Accent or White, full screen.
  const micro = c.type === "microlearning";
  const microHeader = micro
    ? t.hideCoverPage
      ? { ...lessonHeader, surface: "page", size: "M" }
      : cover.includes("ACCENT")
        ? { ...lessonHeader, surface: "brand", size: "full" }
        : cover.includes("WHITE") || !coverImage
          ? { ...lessonHeader, surface: "page", size: "full" }
          : { ...lessonHeader, surface: "image", image: { ...coverImage, decorative: true }, overlay: { tone: (t.coverImageColor ?? "DARK").toUpperCase() === "LIGHT" ? "light" : "dark", opacity: typeof t.coverImageAlpha === "number" ? Math.min(1, Math.max(0, t.coverImageAlpha / 100)) : 0.55 }, size: "full" }
    : lessonHeader;

  const course: CourseInput = {
    id: c.id,
    title: plainText(c.title) || "Imported course",
    ...(c.description && plainText(c.description) && { description: rich(c.description).body }),
    ...(author && { author }),
    ...(authors.length && { authors }),
    ...(c.type === "microlearning" && { format: "microlearning" }),
    ...(c.type === "presentation" && { format: "deck" }),
    cover: coverOut,
    // Rise's own type sizes (body 17px, headings 32/24).
    theme: { preset: "meridian", brand, fonts: faces, textSize: "compact" },
    navigation,
    lessonHeader: microHeader,
    animateBlocks: t.animateBlockEntrance ?? true,
    lessons: lessons.length ? lessons : [{ id: "empty", title: "Untitled lesson", blocks: [] }],
  } as CourseInput;
  const KINDS: Record<string, string> = { guide: "Guide", quickReference: "Quick Reference", video: "Interactive Video", scenario: "Scenario" };
  if (c.type && KINDS[c.type]) r.note(`This was a Rise ${KINDS[c.type]}; it was imported as a course with the same content.`);
  const rep = r.done("rise");
  return { course, report: { converted: rep.converted, skipped: rep.skipped, notes: rep.notes } };
}
