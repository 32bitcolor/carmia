/**
 * Every piece of text the player shows that isn't course content: buttons,
 * status messages, screen-reader labels. A course can override any of them
 * (course.labels), and translations carry them like any other text.
 *
 * Messages use a small ICU subset: {name} inserts a value; plurals are
 * {n, plural, one {# lesson} other {# lessons}} with any CLDR category
 * (zero, one, two, few, many, other) or an exact =0, and # is the number.
 *
 * No zod here: the player imports this without the schema engine. Only the
 * labels the player shell and eagerly loaded blocks need live here; the rest
 * are in labels-*.ts, imported by the (lazy) code that uses them, so they
 * don't count against the player's initial JS. labels-all.ts has them all.
 */
export const CORE_LABELS = {
  startCourse: "Start course",
  resumeCourse: "Resume course",
  reviewCourse: "Review course",
  welcomeBack: "Welcome back, {name}.",
  lessonCount: "{n, plural, one {# lesson} other {# lessons}}",
  minutes: "{n} min",
  percentComplete: "{n}% complete",
  exitCourse: "Exit course",
  sessionEnded: "This session has ended. Open the course from your learning platform again to continue.",
  reviewMode: "Review mode: your progress isn't recorded. To try again for a result, start a new attempt in your learning platform.",
  skipToLesson: "Skip to lesson",
  courseMenu: "Course",
  openMenu: "Open course menu",
  closeMenu: "Close course menu",
  showMenu: "Show course menu",
  hideMenu: "Hide course menu",
  lessonNumber: "Lesson {n}",
  lessonOf: "Lesson {n} of {total}",
  completed: "completed",
  glossary: "Glossary",
  lightMode: "Light mode",
  darkMode: "Dark mode",
  reduceMotion: "Reduce motion",
  upNext: "Up next",
  endReached: "You've reached the end",
  backToOverview: "Back to course overview",
  previousLesson: "Previous lesson",
  nextLesson: "Next lesson",
  searchCourse: "Search course",
  searchPlaceholder: "Search this course",
  closeSearch: "Close search",
  searchResults: "{n, plural, =0 {No results} one {# result} other {# results}}",
  markLessonComplete: "Mark lesson complete",
  lessonComplete: "Lesson complete",
  lessonsList: "Lessons",
  viewFullSize: "View full size: {name}",
  openLink: "Open link",
  courseUpdated: "This course has been updated since your last visit.",
  courseUpdatedReset: "This course has been updated since your last visit, so it starts again from the beginning.",
  dismiss: "Dismiss",
  analyticsNotice: "This course records your progress and answers anonymously, so its authors can improve it.",
  analyticsOff: "Your visit isn't being recorded.",
  analyticsAccept: "OK",
  analyticsDecline: "Don't record my visit",
  lmsOnly: "This course can only be opened from your learning platform. Please launch it there.",
  linkNewTab: "{name} (opens in a new tab)",
  linkNewWindow: "{name} (opens in a new window)",
  microDone: "You've finished",
  backToTop: "Back to the top",
  begin: "Begin",
  displaySettings: "Display settings",
  language: "Language",
  chooseLanguage: "Choose your language",
  languageProgressDiffers: "Some lessons you finished aren't in this language.",
  continueGate: "Complete the activity above to continue.",
  continueGateAll: "{n, plural, one {Complete # more activity above to continue.} other {Complete # more activities above to continue.}}",
  continueGateCorrect: "Answer the question above correctly to continue.",
  notes: "Notes",
  backToText: "Back to the text",
  footnote: "Footnote {n}",
  continue: "Continue",
  mustAnswer: "Answer correctly to continue.",
  tryAgain: "Try again",
  correct: "Correct",
  incorrect: "Incorrect",
  transcript: "Transcript",
  of: "{n} of {total}",
  knowledgeCheck: "Knowledge check",
  answer: "Answer:",
  matching: "Matching",
  yourResponse: "Your response",
  quiz: "Quiz",
  questionNumber: "Question {n}",
  flip: "Flip",
  cardOf: "Card {n} of {total}",
  cardAnswer: "answer",
  cardPrompt: "prompt",
  previousCard: "Previous card",
  nextCard: "Next card",
  audio: "Audio",
  video: "Video",
  quotes: "Quotes",
  previousQuote: "Previous quote",
  nextQuote: "Next quote",
  quoteNumber: "Quote {n}",
  stepsDone: "{n} of {total} done",
  interactiveCanvas: "Interactive canvas",
  interactiveActivity: "Interactive activity",
  seek: "Seek {name}",
  videoUnavailable: "Video unavailable",
  embeddedContent: "Embedded content",
  hotspot: "Hotspot: {name}",
  at: "At {time}",
  question: "Question",
} as const;

import type { BLOCK_LABELS } from "./labels-blocks.ts";
import type { DECK_LABELS } from "./labels-deck.ts";
import type { PRINT_LABELS } from "./labels-print.ts";
import type { QUESTION_LABELS } from "./labels-questions.ts";

export type LabelKey = keyof typeof CORE_LABELS | keyof typeof QUESTION_LABELS | keyof typeof BLOCK_LABELS | keyof typeof PRINT_LABELS | keyof typeof DECK_LABELS;
export type Labels = Partial<Record<LabelKey, string>>;

/** English defaults loaded so far (each labels-*.ts module adds its own when it loads). */
const defaults: Record<string, string> = { ...CORE_LABELS };
export function registerLabels(group: Record<string, string>) {
  Object.assign(defaults, group);
}



/** Languages written right to left (by primary language subtag). */
const RTL = new Set(["ar", "he", "iw", "fa", "ur", "ps", "yi", "dv", "ckb", "sd", "ug", "syr", "ku-arab"]);
export function textDirection(locale: string | undefined): "rtl" | "ltr" {
  const l = (locale ?? "en").toLowerCase();
  return RTL.has(l.split("-")[0]!) || /-(arab|hebr|thaa|syrc)\b/.test(l) ? "rtl" : "ltr";
}

/**
 * The language of a phrase inside rich text (<span lang="fr">), as a clean BCP 47 tag, or null when it isn't one.
 * Screen readers switch voice on it, and browsers pick quotes, hyphens and fonts by it (WCAG 3.1.2).
 */
export function phraseLanguage(raw: string | null | undefined): string | null {
  const s = raw?.trim();
  if (!s || s.length > 35 || !/^[a-z]{2,3}(-|$)/i.test(s)) return null;
  try {
    return Intl.getCanonicalLocales(s)[0] ?? null;
  } catch {
    return null;
  }
}

export interface Phrase {
  text: string;
  lang: string;
}
/** Written without spaces between words, so a phrase may sit right against other letters. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const LETTER = /[\p{L}\p{N}\p{M}]/u;
/** Whether these two characters, side by side, belong to one word. */
const joined = (a: string | undefined, b: string | undefined) => !!a && !!b && LETTER.test(a) && LETTER.test(b) && !UNSPACED.test(a) && !UNSPACED.test(b);

/**
 * Plain text cut where a course phrase starts and ends, each phrase with its language (null for the rest). Whole words,
 * capitals as written, and the longest phrase wins. The pieces always join back to the text.
 */
export function splitPhrases(text: string, phrases: readonly Phrase[]): { text: string; lang: string | null }[] {
  const known = phrases
    .flatMap((p) => {
      const lang = phraseLanguage(p.lang);
      return p.text.trim() && lang ? [{ text: p.text.trim(), lang }] : [];
    })
    .sort((a, b) => b.text.length - a.text.length);
  const out: { text: string; lang: string | null }[] = [];
  let from = 0;
  for (let i = 0; known.length && i < text.length; ) {
    const hit = known.find((p) => text.startsWith(p.text, i) && !joined(text[i - 1], p.text[0]) && !joined(p.text.at(-1), text[i + p.text.length]));
    if (!hit) {
      i++;
      continue;
    }
    if (i > from) out.push({ text: text.slice(from, i), lang: null });
    out.push(hit);
    from = i += hit.text.length;
  }
  if (from < text.length || !out.length) out.push({ text: text.slice(from), lang: null });
  return out;
}

/** Safari writes plain "ar" with Arabic digits, the others with Western ones: the same course reads the same everywhere. "ar-EG" and the like keep their own. */
const numbers = (locale: string) => new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale);

const plurals = new Map<string, Intl.PluralRules>();
function pluralRule(locale: string) {
  let r = plurals.get(locale);
  if (!r) {
    try {
      r = new Intl.PluralRules(locale);
    } catch {
      r = new Intl.PluralRules("en");
    }
    plurals.set(locale, r);
  }
  return r;
}

/** Find the matching close brace for the brace at `open`. */
function closing(s: string, open: number) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

/** Format a message (see the ICU subset above). Unknown placeholders stay as written. */
export function formatMessage(message: string, vars: Record<string, string | number> = {}, locale = "en"): string {
  let out = "";
  let i = 0;
  while (i < message.length) {
    const open = message.indexOf("{", i);
    if (open < 0) {
      out += message.slice(i);
      break;
    }
    out += message.slice(i, open);
    const end = closing(message, open);
    if (end < 0) {
      out += message.slice(open);
      break;
    }
    const body = message.slice(open + 1, end);
    const m = body.match(/^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/);
    if (m) {
      const n = Number(vars[m[1]!] ?? 0);
      const forms = new Map<string, string>();
      const rest = m[2]!;
      let j = 0;
      while (j < rest.length) {
        const sel = rest.slice(j).match(/^\s*(=\d+|\w+)\s*\{/);
        if (!sel) break;
        const o = j + sel[0].length - 1;
        const c = closing(rest, o);
        if (c < 0) break;
        forms.set(sel[1]!, rest.slice(o + 1, c));
        j = c + 1;
      }
      const form = forms.get(`=${n}`) ?? forms.get(pluralRule(locale).select(n)) ?? forms.get("other") ?? "";
      out += formatMessage(form.replace(/#/g, numbers(locale).format(n)), vars, locale);
    } else {
      const key = body.trim();
      const v = vars[key];
      out += v === undefined ? `{${body}}` : typeof v === "number" ? numbers(locale).format(v) : v;
    }
    i = end + 1;
  }
  return out;
}

/** A translator for one course: its own labels over the defaults. */
export function makeT(labels: Labels | undefined, locale = "en") {
  return (key: LabelKey, vars?: Record<string, string | number>) => formatMessage(labels?.[key] || defaults[key] || key, vars, locale);
}
export type T = ReturnType<typeof makeT>;
