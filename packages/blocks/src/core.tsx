import { hasMarkup, letterStyle, mathAsText, mathSource, paragraphCss, paragraphStyle, type LetterStyle } from "@carmia/schema/text-style";
import type { Block, BlockStyle, ColumnWidth, Course, QuestionBank, QuestionKind } from "@carmia/schema";
import type { Answer } from "./questions.ts";
import { followLink, LINK_TARGET, linkOpens } from "./links.ts";
import { BLOCK_CATALOG } from "@carmia/schema/catalog";
import { makeT, phraseLanguage, splitPhrases, textDirection, type Labels, type Phrase, type T } from "@carmia/schema/labels";
import { Reveal, type EntranceName, type StaggerName } from "@carmia/motion";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ElementType, type ReactNode } from "react";

/* ------------------------------------------------------------------- labels */

/** The player's own text in the course's language (course.labels over the English defaults). */
interface LabelsValue {
  t: T;
  locale: string;
  dir: "ltr" | "rtl";
  /** The course's words in other languages, for text that can't say so itself. */
  phrases: readonly Phrase[];
}
const NO_PHRASES: readonly Phrase[] = [];
const EN: LabelsValue = { t: makeT(undefined, "en"), locale: "en", dir: "ltr", phrases: NO_PHRASES };
const LabelsCtx = createContext<LabelsValue>(EN);
export const useT = () => useContext(LabelsCtx).t;
export const useLocale = () => useContext(LabelsCtx);
export function LabelsProvider({ labels, locale = "en", phrases = NO_PHRASES, children }: { labels?: Labels; locale?: string; phrases?: readonly Phrase[]; children: ReactNode }) {
  const value = useMemo(() => ({ t: makeT(labels, locale), locale, dir: textDirection(locale), phrases }), [labels, locale, phrases]);
  return <LabelsCtx.Provider value={value}>{children}</LabelsCtx.Provider>;
}

/** Plain text (a title, a heading, a label), with the course's phrases in other languages said in theirs (WCAG 3.1.2). */
export function Said({ text }: { text: string | undefined }) {
  const { phrases } = useContext(LabelsCtx);
  if (!text || !phrases.length) return text;
  const parts = splitPhrases(text, phrases);
  if (parts.every((p) => !p.lang)) return text;
  // One wrapper: in a row that spaces its children apart, a title must stay one child.
  return (
    <span>
      {parts.map((p, i) =>
        p.lang ? (
          <span key={i} lang={p.lang} dir={textDirection(p.lang)}>
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ runtime */

/** What blocks and quizzes report to the player (which forwards it to the LMS, if any). */
export type TrackEvent =
  | {
      type: "answer";
      source: "knowledge-check" | "quiz";
      questionId: string;
      lessonId?: string;
      /** The block the question is in (knowledge checks and interactive video; a quiz has none). */
      blockId?: string;
      kind: QuestionKind;
      answer: Answer;
      correct: boolean;
      /** Question, learner answer and correct answer as plain text (LMS reports). */
      text: string;
      description: string;
      correctDescription: string;
      choices?: { id: string; text: string }[];
      /** The answer key, same shape as `answer`. */
      correctAnswer: Answer;
      /** Choice / pair / sequence ids in authored order (SCORM letters a, b, c… follow this order). */
      itemIds: string[];
      latencyMs: number;
      /** Learner's confidence before submitting (1 guessing, 2 fairly sure, 3 certain), when the question asks. */
      confidence?: 1 | 2 | 3;
      /** Numeric questions: the range of correct answers (answer ± tolerance). */
      numericRange?: [number, number];
    }
  | { type: "quiz"; lessonId: string; score: number; passed: boolean; attempt: number; correct: number; total: number }
  /** A Storyline block's own result, relayed from its SCORM calls (see the Storyline bridge). */
  | { type: "storyline"; blockId: string; lessonId?: string; completed: boolean; success: "passed" | "failed" | "unknown"; score?: number }
  | {
      type: "survey";
      blockId: string;
      lessonId?: string;
      /** Answered questions only: scale/sentiment points (1–n), a choice id, choice ids, or text. */
      responses: { questionId: string; kind: "scale" | "sentiment" | "choice" | "multi" | "short" | "long"; prompt: string; value: number | string | string[]; choices?: { id: string; text: string }[] }[];
    };

interface LessonRuntime {
  courseId: string;
  completed: ReadonlySet<string>;
  markComplete: (blockId: string) => void;
  /** Navigate to a lesson (provided by the player; absent in the editor). */
  goToLesson?: (lessonId: string) => void;
  /** Lesson ids in course order (for "next lesson" actions). */
  lessonIds: readonly string[];
  /** The course's question banks (for knowledge checks that draw a random question). */
  banks: QuestionBank[];
  track: (e: TrackEvent) => void;
  /** Course glossary and footnotes, referenced from rich text as #term:ID and #fn:ID. */
  glossary: Course["glossary"];
  footnotes: Course["footnotes"];
  /** Course presentation switches (theme.blockEntrance, navigation.videoSpeed). */
  presentation: Presentation;
}
export interface Presentation {
  /** Blocks animate in as they scroll into view. */
  entrance: boolean;
  /** Learners can change video playback speed. */
  videoSpeed: boolean;
}
const PRESENTATION: Presentation = { entrance: true, videoSpeed: true };

const RuntimeCtx = createContext<LessonRuntime>({ courseId: "preview", completed: new Set(), markComplete: () => {}, lessonIds: [], banks: [], track: () => {}, glossary: [], footnotes: [], presentation: PRESENTATION });
export const useRuntime = () => useContext(RuntimeCtx);

/**
 * Knowledge checks (block ids) that a Continue gate below needs answered correctly.
 * Such a check only counts as complete when it's right, and always lets the learner try again.
 */
export const MustPassContext = createContext<ReadonlySet<string>>(new Set());

export function RuntimeProvider({
  courseId,
  goToLesson,
  lessonIds = NONE,
  banks = [],
  glossary = NONE,
  footnotes = NONE,
  track,
  initialCompleted,
  onComplete,
  presentation = PRESENTATION,
  children,
}: {
  courseId: string;
  goToLesson?: (lessonId: string) => void;
  lessonIds?: readonly string[];
  banks?: QuestionBank[];
  glossary?: Course["glossary"];
  footnotes?: Course["footnotes"];
  track?: (e: TrackEvent) => void;
  /** Block completions restored from a saved session (e.g. LMS suspend data). */
  initialCompleted?: readonly string[];
  onComplete?: (blockId: string) => void;
  presentation?: Presentation;
  children: ReactNode;
}) {
  const [completed, setCompleted] = useState<Set<string>>(() => new Set(initialCompleted));
  const markComplete = useCallback(
    (id: string) => {
      setCompleted((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
      onComplete?.(id);
    },
    [onComplete],
  );
  useEffect(() => {
    document.addEventListener("click", followLink);
    return () => document.removeEventListener("click", followLink);
  }, []);
  const trackFn = useCallback((e: TrackEvent) => track?.(e), [track]);
  const value = useMemo(() => ({ courseId, completed, markComplete, goToLesson, lessonIds, banks, track: trackFn, glossary, footnotes, presentation }), [courseId, completed, markComplete, goToLesson, lessonIds, banks, trackFn, glossary, footnotes, presentation]);
  return (
    <RuntimeCtx.Provider value={value}>
      {children}
      {glossary.length > 0 && <TermPopover glossary={glossary} />}
    </RuntimeCtx.Provider>
  );
}
const NONE: never[] = [];

/* ---------------------------------------------------- glossary and footnotes */

/** Footnote numbers for the lesson being shown: id → number (by first appearance) and the block that cites it first. */
export type FootnoteNumbers = Map<string, { n: number; blockId: string }>;
/** What each numbered divider shows. The editor and decks number the whole lesson; a lesson numbers its own. */
export const DividerContext = createContext<ReadonlyMap<string, number> | null>(null);
/** Numbered dividers count up through a lesson; one with a number of its own starts from there. */
export function numberDividers(lessons: readonly { blocks: readonly Block[] }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lessons) {
    let n = 0;
    for (const b of l.blocks) if (b.type === "divider" && b.variant === "numbered") out.set(b.id, (n = b.content.number ?? n + 1));
  }
  return out;
}
export const FootnoteContext = createContext<FootnoteNumbers | null>(null);

const FN_REF = /#fn:([A-Za-z0-9_-]+)/g;
/** Number a lesson's footnote references in reading order. */
export function numberFootnotes(blocks: readonly Block[], known: readonly { id: string }[]): FootnoteNumbers {
  const ids = new Set(known.map((f) => f.id));
  const out: FootnoteNumbers = new Map();
  for (const b of blocks)
    for (const m of JSON.stringify(b.content).matchAll(FN_REF)) if (ids.has(m[1]!) && !out.has(m[1]!)) out.set(m[1]!, { n: out.size + 1, blockId: b.id });
  return out;
}

/**
 * Definition popovers for glossary terms (#term:ID links become .cf-term
 * buttons). One listener for the whole page: click or Enter toggles, hover
 * peeks, Escape closes and returns focus. The definition is wired to the
 * button with aria-describedby so screen readers read it.
 */
function TermPopover({ glossary }: { glossary: Course["glossary"] }) {
  const [open, setOpen] = useState<{ el: HTMLElement; id: string; sticky: boolean } | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const term = open ? glossary.find((g) => g.id === open.id) : undefined;

  useEffect(() => {
    const termOf = (t: EventTarget | null) => (t instanceof Element ? (t.closest(".cf-term") as HTMLElement | null) : null);
    const onClick = (e: MouseEvent) => {
      const el = termOf(e.target);
      if (el) {
        e.preventDefault();
        setOpen((o) => (o?.el === el && o.sticky ? null : { el, id: el.dataset.term!, sticky: true }));
      } else if (!pop.current?.contains(e.target as Node)) setOpen(null);
    };
    const onOver = (e: MouseEvent) => {
      const el = termOf(e.target);
      clearTimeout(hoverTimer.current);
      if (el) hoverTimer.current = setTimeout(() => setOpen((o) => (o?.sticky ? o : { el, id: el.dataset.term!, sticky: false })), 220);
      else if (!pop.current?.contains(e.target as Node)) hoverTimer.current = setTimeout(() => setOpen((o) => (o && !o.sticky ? null : o)), 260);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen((o) => {
        if (o) o.el.focus();
        return null;
      });
    };
    document.addEventListener("click", onClick);
    document.addEventListener("mouseover", onOver);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("mouseover", onOver);
      document.removeEventListener("keydown", onKey);
      clearTimeout(hoverTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = open.el.getBoundingClientRect();
      const w = Math.min(320, window.innerWidth - 24);
      const below = r.bottom + 8 + (pop.current?.offsetHeight ?? 120) < window.innerHeight;
      setPos({ top: below ? r.bottom + 8 : Math.max(8, r.top - 8 - (pop.current?.offsetHeight ?? 120)), left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) });
    };
    place();
    open.el.setAttribute("aria-expanded", "true");
    open.el.setAttribute("aria-describedby", "cf-termpop");
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      open.el.setAttribute("aria-expanded", "false");
      open.el.removeAttribute("aria-describedby");
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  if (!open || !term) return null;
  return (
    <div ref={pop} id="cf-termpop" role="tooltip" className="cf-theme cf-termpop" data-surface="raised" style={{ top: pos?.top ?? -9999, left: pos?.left ?? 0 }}>
      <p className="cf-termpop__term"><Said text={term.term} /></p>
      <Html className="cf-termpop__def" html={term.definition} />
    </div>
  );
}

/**
 * Print / PDF rendering: the print presentations of interactive blocks
 * (from "@carmia/blocks/print", loaded only when printing). null = screen.
 */
export const PrintContext = createContext<Partial<Record<string, ComponentType<BlockProps<never>>>> | null>(null);
export const usePrint = () => useContext(PrintContext);

/** Review mode: comment pins on blocks (reviewer view and studio). null = no pins. */
export interface CommentBridge {
  counts: Record<string, number>;
  /** The block whose thread is open. */
  active?: string;
  onComment: (blockId: string) => void;
}
export const CommentContext = createContext<CommentBridge | null>(null);

function CommentPin({ blockId }: { blockId: string }) {
  const c = useContext(CommentContext);
  if (!c) return null;
  const n = c.counts[blockId] ?? 0;
  return (
    <button type="button" className="cf-commentpin" data-count={n || undefined} data-active={c.active === blockId || undefined} aria-label={n ? `${n} comment${n === 1 ? "" : "s"} on this block` : "Comment on this block"} onClick={() => c.onComment(blockId)}>
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />
      </svg>
      {n > 0 && <span>{n}</span>}
    </button>
  );
}

/** The lesson a block is rendered in (for tracking). */
export const LessonIdContext = createContext<string | undefined>(undefined);

/* ------------------------------------------------------------------ editing */

type FieldPath = (string | number)[];

/**
 * Supplied by the studio to turn the renderer into an editor. The player never
 * provides it, so learners get exactly the static path (and no editor code).
 */
export interface EditBridge {
  setField: (blockId: string, path: FieldPath, value: unknown) => void;
  /** The studio's rich-text editor (Tiptap); kept out of the blocks package. */
  RichEditor: ComponentType<{ html: string; onChange: (html: string) => void; className?: string; placeholder?: string; label?: string; inline?: boolean; item?: unknown }>;
  /** For a list typed on the canvas: what Enter and Backspace do in one item (passed on to RichEditor). */
  itemKeys?: (blockId: string, field: FieldPath, above: string | null) => unknown;
  /** What an empty media block shows on the canvas: ways to add its file or link. */
  Starter?: ComponentType<{ block: Block }>;
  /** Goes around a table on the canvas: menus for its rows and columns. */
  TableTools?: ComponentType<{ block: Block; children: ReactNode }>;
}

const EditCtx = createContext<EditBridge | null>(null);
const BlockIdCtx = createContext<string | null>(null);

export function EditingProvider({ bridge, children }: { bridge: EditBridge; children: ReactNode }) {
  return <EditCtx.Provider value={bridge}>{children}</EditCtx.Provider>;
}

/** True inside the studio's editable canvas. */
export const useEditing = () => useContext(EditCtx) !== null;

/** In the editor: the way to fill this empty block, else null (learners read that it's unavailable). */
export function useStarter(block: Block): ReactNode {
  const Starter = useContext(EditCtx)?.Starter;
  return Starter ? <Starter block={block} /> : null;
}

/** In the editor: the table with tools around it; for learners, just the table. */
export function WithTableTools({ block, children }: { block: Block; children: ReactNode }) {
  const Tools = useContext(EditCtx)?.TableTools;
  return Tools ? <Tools block={block}>{children}</Tools> : children;
}

/** In the editor: write any field of the current block (null when not editing). */
export function useBlockSetter(): ((path: FieldPath, value: unknown) => void) | null {
  const bridge = useContext(EditCtx);
  const blockId = useContext(BlockIdCtx);
  return bridge && blockId ? (path, value) => bridge.setField(blockId, path, value) : null;
}

function useFieldSetter(field?: FieldPath) {
  const bridge = useContext(EditCtx);
  const blockId = useContext(BlockIdCtx);
  if (!bridge || !blockId || !field) return null;
  return { bridge, blockId, set: (v: unknown) => bridge.setField(blockId, field, v) };
}

/**
 * Plain text that becomes editable in place in the studio. Uncontrolled while
 * focused (so the caret never jumps); external changes (a co-editor, undo)
 * are applied whenever they differ from what this field last wrote.
 */
export function Txt({ format, ...p }: { value?: string; field?: FieldPath; as?: ElementType; className?: string; placeholder?: string; /** Its words can be formatted (schema InlineText): a heading, name or caption. */ format?: boolean }) {
  return format ? <Formatted {...p} /> : <Plain {...p} />;
}

/** A heading, name or caption's words, with any formatting they have. */
export function Words({ text }: { text: string | undefined }) {
  const clean = useClean(text && hasMarkup(text) ? outer(text).inner : undefined);
  return clean ? <span dangerouslySetInnerHTML={{ __html: clean }} /> : <Said text={text} />;
}
/** The paragraph around formatted words says how they're aligned; that goes on the heading itself. */
function outer(text: string) {
  const m = /^<p(?:\s+style="([^"]*)")?>([\s\S]*)<\/p>$/.exec(text);
  return { style: paragraphStyle(m?.[1]), inner: m ? m[2]! : text };
}

function Formatted({ value, field, as: As = "span", className, placeholder }: { value?: string; field?: FieldPath; as?: ElementType; className?: string; placeholder?: string }) {
  const edit = useFieldSetter(field);
  if (edit) {
    const Editor = edit.bridge.RichEditor;
    return (
      <As className={className} data-inline-edit="">
        <Editor inline html={value ?? ""} onChange={(v) => edit.set(v)} placeholder={placeholder ?? "Type…"} label={placeholder ?? (field ? String(field[field.length - 1]).replace(/^./, (c) => c.toUpperCase()) : "Text")} />
      </As>
    );
  }
  if (!value) return null;
  const { align, lineHeight } = outer(value).style;
  return (
    <As className={className} style={align || lineHeight ? { textAlign: align, lineHeight, ...(As === "span" && { display: "block" }) } : undefined}>
      <Words text={value} />
    </As>
  );
}

function Plain({ value, field, as: As = "span", className, placeholder }: { value?: string; field?: FieldPath; as?: ElementType; className?: string; placeholder?: string }) {
  const edit = useFieldSetter(field);
  const ref = useRef<HTMLElement>(null);
  const last = useRef(value ?? "");
  useEffect(() => {
    const el = ref.current;
    if (!el || !edit) return;
    if ((value ?? "") !== last.current || el.textContent !== (value ?? "")) {
      if ((value ?? "") !== el.textContent) el.textContent = value ?? "";
      last.current = value ?? "";
    }
  }, [value, edit]);
  if (!edit) return value ? <As className={className}>
      <Said text={value} />
    </As> : null;
  return (
    <As
      ref={ref}
      className={`${className ?? ""} cf-editable`}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder ?? "Type…"}
      role="textbox"
      aria-label={placeholder ?? (field ? String(field[field.length - 1]).replace(/^\d+$/, "item") : "Text")}
      onInput={(e: React.FormEvent<HTMLElement>) => {
        last.current = e.currentTarget.textContent ?? "";
        edit.set(last.current);
      }}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === "Enter") e.preventDefault();
      }}
    />
  );
}

/** Exact corners, width and spacing for a button or a row of them. */
export const buttonLook = ({ radius, width, spacing }: { radius?: number; width?: number; spacing?: number }) =>
  ({ ...(radius !== undefined && { "--cf-btn-radius": `${radius}px` }), ...(width !== undefined && { "--cf-btn-width": `${width}px` }), ...(spacing !== undefined && { gap: spacing }) }) as CSSProperties;

/* ---------------------------------------------------------------- rich text */

const ALLOWED: Record<string, string[]> = {
  H2: ["style"], H3: ["style"], H4: ["style"], H5: ["style"],
  P: ["style"], BR: [], STRONG: [], B: [], EM: [], I: [], U: [], S: [], CODE: [], MARK: [], SUB: [], SUP: [],
  UL: [], OL: [], LI: ["style"], A: ["href", "data-open"], SPAN: ["lang", "style", "data-math"],
};

/** Size, font and spacing as learners get them: sizes follow the reader's own text size, and big ones shrink on a phone. */
export const shownLetters = (l: LetterStyle) =>
  [l.size && `font-size: ${l.size > 28 ? `min(${l.size / 16}rem, ${Math.round(l.size / 2 + 60) / 10}vw)` : `${l.size / 16}rem`}`, l.size && "line-height: 1.3", l.font && `font-family: ${l.font === "heading" || l.font === "body" ? `var(--cf-font-${l.font})` : `'${l.font}', var(--cf-font-body)`}`, l.spacing && `letter-spacing: ${l.spacing / 16}em`].filter(Boolean).join("; ");

/** Draws a formula. Loaded with the first text that has one: courses without math never fetch it. */
let drawMath: ((latex: string) => string) | null = null;
let loadingMath: Promise<unknown> | null = null;
/** True once this text can be drawn as it should be (its formulas show as LaTeX until then). */
export function useMathReady(html: string | undefined): boolean {
  const needs = !!html && !drawMath && html.includes("data-math");
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!needs) return;
    let live = true;
    loadingMath ??= import("./math.ts").then((m) => void (drawMath = m.mathHtml), () => void (loadingMath = null));
    void loadingMath.then(() => live && redraw((n) => n + 1));
    return () => void (live = false);
  }, [needs]);
  return !needs;
}
/** "(opens in a new tab)": the words a labeled link has, without its name. */
function useLinkNote() {
  const t = useT();
  return useCallback((opens: "tab" | "window") => t(opens === "tab" ? "linkNewTab" : "linkNewWindow", { name: "" }).trim(), [t]);
}
/**
 * Where a code block's code runs. Null: in a frame made from text, as in every published course. The studio's pages
 * don't let such a frame run code, so there it's the address of a page that does (apps/studio/public/code-frame.html).
 */
export const CodeFrameContext = createContext<string | null>(null);

/** For screen readers, at the end of a button's or card's words: that its website opens in a new tab or window. */
export function LinkNote({ link }: { link: object | null }) {
  const note = useLinkNote();
  if (!link || !("target" in link) || link.target !== "_blank") return null;
  return <span className="cf-sr"> {note("data-open" in link ? "window" : "tab")}</span>;
}
/** Rich text ready to put on the page, with any formulas drawn. */
function useClean(html: string | undefined): string {
  const ready = useMathReady(html);
  const linkNote = useLinkNote();
  return useMemo(() => (html ? sanitize(html, { linkNote }) : ""), [html, ready, linkNote]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Rich text outside a block: a course's or lesson's description, a definition. */
export function Html({ html, as: As = "div", ...props }: { html: string; as?: ElementType; className?: string } & Record<string, unknown>) {
  return <As {...props} dangerouslySetInnerHTML={{ __html: useClean(html) }} />;
}

interface TextRefs {
  terms?: ReadonlySet<string>;
  footnotes?: FootnoteNumbers | null;
  /** The accessible name of footnote n (translated). */
  footnoteLabel?: (n: number) => string;
  /** Said after a link's words when it opens somewhere else (translated). */
  linkNote?: (opens: "tab" | "window") => string;
}

/**
 * Allow-list sanitizer for the RichText subset (see schema/primitives.ts).
 * With `refs`, #term:ID links become glossary buttons and #fn:ID links become
 * numbered footnote references; references to missing entries become plain text.
 */
export function sanitize(html: string, refs?: TextRefs): string {
  // No DOM (server render): plain text only. Escape what's left, since stripping tags alone can leave a
  // fragment like `<img src=x onerror=…` that the browser would complete into a tag.
  if (typeof DOMParser === "undefined") return mathAsText(html).replace(/<[^>]*>/g, "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      walk(child);
      const allowed = ALLOWED[child.tagName];
      if (!allowed) {
        child.replaceWith(...Array.from(child.childNodes));
        continue;
      }
      for (const attr of Array.from(child.attributes)) if (!allowed.includes(attr.name)) child.removeAttribute(attr.name);
      // A phrase in another language. Its direction goes with it, so an Arabic phrase reads right in an English line.
      if (child.tagName === "SPAN" && child.hasAttribute("data-math")) {
        const latex = mathSource(child.getAttribute("data-math"));
        const el = doc.createElement("span");
        el.className = "cf-inlinemath";
        if (drawMath) el.innerHTML = drawMath(latex);
        else el.textContent = latex;
        child.replaceWith(el);
        continue;
      }
      if (child.tagName === "SPAN") {
        const lang = phraseLanguage(child.getAttribute("lang"));
        const look = letterStyle(child.getAttribute("style"));
        const css = shownLetters(look);
        if (!lang && !css && !look.color && !look.highlight) {
          child.replaceWith(...Array.from(child.childNodes));
          continue;
        }
        if (lang) (child.setAttribute("lang", lang), child.setAttribute("dir", textDirection(lang)));
        else child.removeAttribute("lang");
        if (css) child.setAttribute("style", css);
        else child.removeAttribute("style");
        // Colors are the theme's to solve for each surface (see themeToCss).
        if (look.color) child.setAttribute("data-ink", look.color);
        if (look.highlight) child.setAttribute("data-accent", look.highlight);
        continue;
      }
      if (allowed.includes("style")) {
        const css = paragraphCss(paragraphStyle(child.getAttribute("style")));
        if (css) child.setAttribute("style", css);
        else child.removeAttribute("style");
        continue;
      }
      if (child.tagName === "A") {
        const href = child.getAttribute("href") ?? "";
        const opens = linkOpens(child.getAttribute("data-open"));
        child.removeAttribute("data-open");
        const term = /^#term:(.+)$/.exec(href)?.[1];
        const fn = /^#fn:(.+)$/.exec(href)?.[1];
        if (term !== undefined || fn !== undefined) {
          if (term !== undefined && refs?.terms?.has(term)) {
            const b = doc.createElement("button");
            b.setAttribute("type", "button");
            b.className = "cf-term";
            b.dataset.term = term;
            b.setAttribute("aria-expanded", "false");
            b.append(...Array.from(child.childNodes));
            child.replaceWith(b);
          } else if (fn !== undefined && refs?.footnotes?.has(fn)) {
            const n = refs.footnotes.get(fn)!.n;
            const sup = doc.createElement("sup");
            sup.className = "cf-fnref";
            const a = doc.createElement("a");
            a.setAttribute("href", `#cf-fn-${fn}`);
            a.setAttribute("aria-label", refs.footnoteLabel?.(n) ?? `Footnote ${n}`);
            a.textContent = String(n);
            sup.append(a);
            child.replaceWith(sup);
          } else if (fn !== undefined) child.remove();
          else child.replaceWith(...Array.from(child.childNodes));
          continue;
        }
        // Lesson links (Rise's hyperlinks to lessons): #lesson:ID, or #lesson:ID/BLOCKID for one block.
        const lesson = /^#lesson:([\w-]+)(?:\/([\w-]+))?$/.exec(href);
        if (lesson) {
          child.setAttribute("href", `#/lesson/${lesson[1]}${lesson[2] ? `/${lesson[2]}` : ""}`);
          child.className = "cf-lessonlink";
          continue;
        }
        if (!/^(https?:|mailto:|#)/i.test(href)) child.removeAttribute("href");
        else if (/^https?:/i.test(href)) {
          child.setAttribute("target", LINK_TARGET[opens]);
          child.setAttribute("rel", "noopener noreferrer");
          if (opens !== "tab") child.setAttribute("data-open", opens);
          const note = opens !== "same" && child.textContent?.trim() && refs?.linkNote?.(opens);
          if (note) {
            const said = doc.createElement("span");
            said.className = "cf-sr";
            said.textContent = ` ${note}`;
            child.append(said);
          }
        }
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

export function Rich({ html, as: As = "div", className, field, placeholder, label: name, item }: { html: string; as?: "div" | "span" | "p"; className?: string; field?: FieldPath; placeholder?: string; /** What this text is, for screen readers in the editor. */ label?: string; /** One of a list's items (Enter starts the next): the words of the item above, or null in the first. */ item?: string | null }) {
  const edit = useFieldSetter(field);
  const { glossary } = useContext(RuntimeCtx);
  const footnotes = useContext(FootnoteContext);
  const terms = useMemo(() => new Set(glossary.map((g) => g.id)), [glossary]);
  const t = useT();
  const linkNote = useLinkNote();
  const mathReady = useMathReady(html);
  const clean = useMemo(() => (edit ? "" : sanitize(html, { terms, footnotes, footnoteLabel: (n) => t("footnote", { n }), linkNote })), [html, edit, terms, footnotes, t, linkNote, mathReady]); // eslint-disable-line react-hooks/exhaustive-deps
  if (edit) {
    const Editor = edit.bridge.RichEditor;
    const label = name ?? (field ? String(field[field.length - 1]).replace(/^\d+$/, "item").replace(/^./, (c) => c.toUpperCase()) : "Text");
    return <Editor html={html} onChange={(h) => edit.set(h)} className={className} placeholder={placeholder} label={label} item={item !== undefined && edit.bridge.itemKeys?.(edit.blockId, field!, item)} />;
  }
  return <As className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}

/* -------------------------------------------------------------------- frame */

export interface BlockProps<B extends Block = Block> {
  block: B;
}

const ENTRANCE_DEFAULT: Partial<Record<Block["type"], EntranceName>> = {
  image: "reveal",
  statement: "blur",
  stats: "fade",
  // The hero choreographs its own entrance (image push-in, text rising in sequence).
  hero: "none",
};

// Block narration loads only for blocks that have it.
const NarrationPlayer = lazy(() => import("./narration.tsx"));

/** Narration for one item (an accordion panel, a step, a marker), loaded on demand. */
export function NarrationSlot({ narration, label }: { narration?: { src: string; position?: "top" | "bottom"; transcript?: string }; label: string }) {
  if (!narration?.src) return null;
  return (
    <Suspense fallback={<div className="cf-narration cf-narration--loading" aria-hidden />}>
      <NarrationPlayer narration={{ position: "bottom", ...narration }} label={label} />
    </Suspense>
  );
}

/**
 * Every block renders inside a Frame: the full-width band (surface + padding)
 * and the centered column. The entrance animation is applied here so block
 * components never deal with scroll triggers themselves.
 */
export function Frame({
  block,
  children,
  width,
  surface,
  className,
  bleed = false,
  itemCount,
  vars,
}: {
  block: Block;
  children: ReactNode;
  width?: ColumnWidth;
  surface?: BlockStyle["surface"];
  className?: string;
  /** Content ignores the column and gutters (full-bleed media). */
  bleed?: boolean;
  itemCount?: number;
  /** The block's own settings, as CSS variables (undefined ones are left out). */
  vars?: Record<`--cf-${string}`, string | number | undefined>;
}) {
  const s = block.style;
  const meta = BLOCK_CATALOG[block.type];
  const w = s.width ?? width ?? meta.defaultWidth;
  const surf = surface ?? s.surface;
  const { presentation } = useRuntime();
  const entrance: EntranceName = !presentation.entrance ? "none" : s.entrance === "auto" ? (ENTRANCE_DEFAULT[block.type] ?? "rise") : s.entrance;
  // Colored bands get more room by default so they read as deliberate sections.
  const bg = s.background?.toLowerCase();
  const band = surf !== "page" || !!bg;
  // A spacing step, or exact pixels (Rise's custom padding).
  const pad = (v: BlockStyle["paddingTop"]) => (typeof v === "number" ? `${v}px` : v === "none" ? "0px" : `var(--cf-pad-${band && v === "M" ? "L" : v})`);
  const style = {
    "--cf-pt": pad(s.paddingTop),
    "--cf-pb": pad(s.paddingBottom),
    ...(s.backgroundImage && s.overlayOpacity !== undefined && { "--cf-overlay": s.overlayOpacity }),
    ...(s.headingSpacing && s.headingSpacing !== "S" && { "--cf-heading-gap": s.headingSpacing === "M" ? "1.3em" : "2.1em" }),
    ...(s.headingAlign && s.headingAlign !== "start" && { "--cf-heading-align": s.headingAlign }),
    ...(s.cornerRadius !== undefined && { "--cf-radius-sm": `${s.cornerRadius}px`, "--cf-radius-md": `${s.cornerRadius}px`, "--cf-radius-lg": `${s.cornerRadius}px` }),
    ...vars,
  } as CSSProperties;
  const comments = useContext(CommentContext);
  const narration = block.narration?.src ? block.narration : undefined;
  const narrationEl = narration && (
    <Suspense fallback={<div className="cf-narration cf-narration--loading" aria-hidden />}>
      <NarrationPlayer narration={narration} label={meta.label} />
    </Suspense>
  );
  return (
    <section
      className={`cf-block cf-${block.type} ${className ?? ""}`}
      data-cf-block={block.type}
      data-variant={block.variant}
      data-surface={surf}
      data-bg={bg}
      data-cards={s.plainCards ? "plain" : undefined}
      data-corners={s.corners && s.corners !== "theme" ? s.corners : undefined}
      data-width={w}
      data-bleed={bleed || undefined}
      id={`block-${block.id}`}
      style={style}
      data-commenting={comments?.active === block.id || undefined}
    >
      <CommentPin blockId={block.id} />
      {s.backgroundImage && (
        <div className="cf-block__bg" aria-hidden>
          <img src={s.backgroundImage.src} alt="" style={{ objectPosition: `${s.backgroundImage.focal.x * 100}% ${s.backgroundImage.focal.y * 100}%` }} />
        </div>
      )}
      <BlockIdCtx.Provider value={block.id}>
      <Reveal
        className="cf-block__inner"
        entrance={entrance}
        stagger={s.stagger as StaggerName}
        staggerDefault={meta.hasItems ? "sequence" : "none"}
        count={itemCount}
      >
        {narration?.position === "top" && narrationEl}
        {children}
        {narration && narration.position !== "top" && narrationEl}
      </Reveal>
      </BlockIdCtx.Provider>
    </section>
  );
}

export function BlockHeading({ children, level = 2, field, placeholder }: { children?: string; level?: 2 | 3; field?: FieldPath; placeholder?: string }) {
  const editing = useEditing();
  // In the editor an optional heading only shows when it has text or is required (placeholder given).
  if (!children && !(editing && field && placeholder)) return null;
  return <Txt format as={`h${level}`} className={`cf-heading cf-h${level}`} value={children} field={field} placeholder={placeholder} />;
}
