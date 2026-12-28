/**
 * Rise import fidelity: imports a Rise 360 course block by block and reports, for every Rise block and quiz
 * question, what it became in Carmia and whether any of its text or media was lost. Used by
 * scripts/rise-fidelity.ts (a release gate on real exports) and the unit tests (synthetic exports).
 *
 * The text check is strict: every paragraph, list item and cell of learner-facing text in the Rise block (HTML
 * stripped, entities decoded, whitespace collapsed) must appear in what the block imports as. Settings values,
 * storage keys and Rise defaults that never show (a quote's hidden background, an unlocked continue's hint) are
 * not text.
 */
import { convertRise, type RiseData } from "./rise.ts";
/* ---------------------------------------------------------------- text and media */

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…" };
export const plain = (s: string) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e.toLowerCase()] ?? m)))
    .replace(/[\s\u00a0\u200b]+/g, " ")
    .trim();

/** Keys whose values are identifiers or settings, never learner-facing text. */
const NOT_TEXT = new Set(["id", "type", "family", "variant", "globalBlockId", "metadata", "key", "originalUrl", "url", "src", "crushedKey", "useCrushedKey", "mimeType", "embedProviderName", "thumbnailUrl", "poster", "providerName", "html", "sourceUrl", "fontId", "color", "backgroundColor", "textColor", "zoom"]);
const looksLikeSetting = (s: string) => /^[A-Z0-9_]+$/.test(s) || /^#[0-9a-f]{3,8}$/i.test(s) || /^(https?:|data:|\/\/|blob:)/.test(s) || /^[\w-]+\.(jpe?g|png|gif|svg|webp|mp4|mp3|m4a|wav|pdf|zip|vtt|docx?|xlsx?|pptx?)$/i.test(s) || /^[a-z]+([A-Z][a-z]+)+$/.test(s) || /^[\w-]{20,}$/.test(s) || /^[a-z][a-z_-]*$/.test(s.trim()) || /^[\w.-]+(\/[\w.-]+)+$/.test(s);

/** Every piece of learner-facing text in a Rise block. */
const BREAK = /<\/?(?:p|div|li|ul|ol|td|th|tr|table|h[1-6]|br|blockquote)\b[^>]*>/gi;
export function texts(v: unknown, out: string[] = [], key = ""): string[] {
  if (typeof v === "string") {
    if (NOT_TEXT.has(key) || looksLikeSetting(v)) return out;
    // Code is kept as written; everything else is compared paragraph by paragraph (a title and its description can become separate fields).
    const pieces = key === "code" ? [plain(v.replace(/</g, "&lt;").replace(/&lt;(?=[^;]{0,8};)/g, "<"))] : v.split(BREAK).map(plain);
    for (const t of pieces) if (/\p{L}/u.test(t) && t.length > 1) out.push(t.replace(/^[-–—]\s+/, ""));
  } else if (Array.isArray(v)) for (const x of v) texts(x, out, key);
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const [k, x] of Object.entries(o)) {
      // Rise keeps a locked-continue hint even when the button isn't locked; it never shows then.
      if (k === "completeHint" && !o.type) continue;
      if (!NOT_TEXT.has(k) || k === "html") texts(x, out, k === "html" ? "" : k);
    }
  }
  return out;
}
/** Every media file a Rise block points at, as the names it may be stored under (export file name, storage key). */
export function media(v: unknown, out: string[][] = []): string[][] {
  if (Array.isArray(v)) for (const x of v) media(x, out);
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const names = [o.src, o.key, o.crushedKey].filter((f): f is string => typeof f === "string" && /\.\w{2,5}$/.test(f) && !/^https?:/.test(f));
    if (names.length && !out.some((n) => n[0] === names[0])) out.push(names);
    for (const x of Object.values(o)) media(x, out);
  }
  return out;
}
/** All strings in what Carmia made, as one searchable text, plus its media references. */
function flatten(v: unknown, acc: { text: string[]; media: string[] } = { text: [], media: [] }) {
  if (typeof v === "string") {
    if (v.startsWith("riseasset:")) acc.media.push(decodeURIComponent(v.slice(10)));
    else acc.text.push(plain(v));
  } else if (Array.isArray(v)) for (const x of v) flatten(x, acc);
  else if (v && typeof v === "object") for (const x of Object.values(v)) flatten(x, acc);
  return acc;
}
/** Every string as stored (code stays code). */
function flattenRaw(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) flattenRaw(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) flattenRaw(x, out);
  return out;
}
const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ");

/* ---------------------------------------------------------------- per block */

interface FidelityRow {
  lesson: string;
  rise: string;
  carmia: string[];
  texts: number;
  lostText: string[];
  media: number;
  lostMedia: string[];
  skipped: string[];
  /** The Rise block itself was empty (nothing to keep). */
  empty: boolean;
  notes: string[];
}

function check(data: RiseData, lesson: RiseData["course"]["lessons"][number], item: unknown, label: string): FidelityRow {
  const one = { ...lesson, items: [item] } as typeof lesson;
  const { course, report } = convertRise({ course: { ...data.course, lessons: [one] } }, { assetBase: "riseasset:" });
  const lessonOut = (course.lessons ?? [])[0] as { blocks?: unknown[]; quiz?: unknown } | undefined;
  const made = flatten(course.lessons);
  const hay = norm(made.text.join(" \u0001 "));
  // A plain paragraph's leftover heading never shows in Rise either.
  const b = item as { type?: string; variant?: string; items?: { heading?: unknown }[] };
  const want = texts(b.type === "text" && b.variant === "paragraph" ? { ...b, items: (b.items ?? []).map(({ heading: _old, ...rest }) => rest) } : item);
  const raw = norm(flattenRaw(course.lessons).join(" \u0001 "));
  const lostText = [...new Set(want)].filter((t) => !hay.includes(norm(t)) && !raw.includes(norm(t)));
  const it = item as { family?: string; variant?: string; items?: { background?: unknown }[] };
  // Rise stores a default background picture on every quote, but only "quote on image" shows it.
  const shown = it.family === "quote" && it.variant !== "background" ? { ...it, items: (it.items ?? []).map(({ background: _bg, ...rest }) => rest) } : item;
  const want_m = media(shown);
  const got_m = new Set(made.media);
  const lostMedia = want_m.filter((names) => !names.some((m) => [...got_m].some((g) => g === m || g.endsWith(`/${m}`) || m.endsWith(`/${g}`)))).map((n) => n[0]!);
  const blocks = (lessonOut?.blocks ?? []) as { type?: string; variant?: string }[];
  const carmia = blocks.map((b) => (b.variant ? `${b.type} (${b.variant})` : String(b.type)));
  if (lessonOut && "quiz" in lessonOut && lessonOut.quiz) carmia.push("quiz question");
  return {
    lesson: lesson.title || (lesson.type === "quiz" ? "Quiz" : "Lesson"),
    rise: label,
    carmia,
    texts: want.length,
    lostText,
    media: want_m.length,
    lostMedia,
    skipped: report.skipped.filter((s) => !/^empty /.test(s.kind)).map((s) => `${s.kind}: ${s.reason}`),
    empty: report.skipped.some((s) => /^empty /.test(s.kind)),
    notes: report.notes ?? [],
  };
}

export function fidelity(data: RiseData): FidelityRow[] {
  const rows: FidelityRow[] = [];
  for (const lesson of data.course.lessons) {
    const items = ((lesson as { items?: unknown[] }).items ?? []) as Record<string, unknown>[];
    if (lesson.type === "section") continue;
    for (const it of items) {
      const label = lesson.type === "quiz" ? `Quiz: ${String(it.type).toLowerCase().replace(/_/g, " ")}` : [it.family, it.variant].filter(Boolean).join(" · ") || String(it.type);
      rows.push(check(data, lesson, it, label));
    }
  }
  return rows;
}


/** A row loses something: text, media, or the whole block. */
export const isLossy = (r: FidelityRow) => r.lostText.length > 0 || r.lostMedia.length > 0 || r.skipped.length > 0;

/** The report as Markdown (the public fidelity report is built from it). */
export function fidelityMarkdown(title: string, rows: FidelityRow[]): string {
  const real = rows.filter((r) => !r.empty);
  const lossy = real.filter(isLossy);
  const sum = (f: (r: FidelityRow) => number) => real.reduce((n, r) => n + f(r), 0);
  const t = sum((r) => r.texts), lt = sum((r) => r.lostText.length), m = sum((r) => r.media), lm = sum((r) => r.lostMedia.length);
  return [
    `# Rise import fidelity: ${title}`,
    "",
    `${real.length} Rise blocks and quiz questions; ${real.length - lossy.length} imported with nothing lost.${rows.length > real.length ? ` (${rows.length - real.length} empty in Rise, not counted.)` : ""}`,
    `Text: ${t - lt} of ${t} pieces kept. Media: ${m - lm} of ${m} files kept.`,
    "",
    "| Rise block | Imports as | Text kept | Media kept | Lost |",
    "|---|---|---|---|---|",
    ...rows.map((r) =>
      r.empty
        ? `| ${r.rise} | (empty in Rise) | – | – | – |`
        : `| ${r.rise} | ${r.carmia.join(", ") || "nothing"} | ${r.texts - r.lostText.length}/${r.texts} | ${r.media - r.lostMedia.length}/${r.media} | ${[...r.lostText.map((x) => `“${x.slice(0, 60)}”`), ...r.lostMedia, ...r.skipped].join("; ").replace(/\|/g, "\\|") || "nothing"} |`,
    ),
    "",
  ].join("\n");
}
