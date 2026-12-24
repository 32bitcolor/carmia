"use client";

/** The bar over selected text: everything a selection can be given, for any rich text field and any formattable heading. */
import { linkOpens, type LinkOpens } from "@carmia/blocks";
import { AArrowDown, AArrowUp, AlignCenter, AppWindow, SquarePlus, AlignJustify, AlignLeft, AlignRight, ArrowLeft, Asterisk, Baseline, BookA, Bold, Highlighter, IndentDecrease, IndentIncrease, Italic, Languages, Link as LinkIcon, List, ListOrdered, MoveHorizontal, MoveVertical, RemoveFormatting, Sigma, TextSelect, Check, ChevronDown, SquareArrowRight, Strikethrough, Subscript as SubIcon, Superscript as SupIcon, Underline } from "lucide-react";
import { LETTER_SPACINGS, LINE_HEIGHTS, mathSource, MAX_MATH, TEXT_SIZE } from "@carmia/schema/text-style";
import { type useEditor, useEditorState } from "@tiptap/react";
import { memo, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LanguagePanel } from "./phrase-language";
import type { RichRefs } from "./rich-refs";
import { SwatchesContext } from "./swatches";
import { FontList, facesOf, fontName, fontOption, type FontChoice } from "../theme/FontSelect";
import { mathOf, canIndent, clearFormatting, indent, lettersOf, paragraphOf, setAlign, setLetters, setLineHeight } from "./text-format";

/** What the bar has open under it. */
export type Panel = null | "term" | "note" | "lesson" | "language" | "link" | "color" | "highlight" | "align" | "line" | "spacing" | "font" | "math";
export type Ed = NonNullable<ReturnType<typeof useEditor>>;

const btn = (active: boolean) => `grid size-8 shrink-0 place-items-center rounded-md transition focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-35 ${active ? "bg-accent/12 text-accent" : "text-ink-2 hover:bg-black/[0.05] hover:text-ink"}`;
/** One button of the bar. `expanded`: it opens something under it. */
function B({ label, active = false, disabled, expanded, onClick, children }: { label: string; active?: boolean; disabled?: boolean; expanded?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    // Pressing it keeps the text selected and focused.
    <button type="button" aria-label={label} title={label} aria-pressed={expanded === undefined ? active : undefined} aria-expanded={expanded} disabled={disabled} className={btn(active || !!expanded)} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );
}
const pick = "h-8 rounded-md border border-transparent bg-transparent px-1.5 text-[12.5px] font-medium text-ink-2 hover:bg-black/[0.05] focus-visible:outline-2 focus-visible:outline-accent";
/** Under the bar, or over it when the bar is near the bottom of the window (data-up). */
const under = "absolute left-0 top-full z-10 mt-1.5 [[data-up]_&]:top-auto [[data-up]_&]:bottom-full [[data-up]_&]:mt-0 [[data-up]_&]:mb-1.5 rounded-xl border border-line bg-white p-3 text-[13px] shadow-[0_10px_28px_-6px_rgb(16_18_24/0.25)]";

const ALIGN = [["left", "Left", AlignLeft], ["center", "Center", AlignCenter], ["right", "Right", AlignRight], ["justify", "Justify", AlignJustify]] as const;
const TEXT_COLORS = ["#111827", "#6b7280", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#db2777"];
const MARKERS = ["#fef08a", "#fed7aa", "#fecaca", "#bbf7d0", "#bae6fd", "#ddd6fe"];

/** The size the selection has now, in the pixels authors know (16 is the usual text size). */
function sizeNow(e: Ed): number {
  const own = lettersOf(e).size;
  if (own) return own;
  const { node } = e.view.domAtPos(e.state.selection.from);
  const el = node instanceof Element ? node : node.parentElement;
  return el ? Math.round(parseFloat(getComputedStyle(el).fontSize)) : 16;
}

/**
 * Memoized, and the active states come from useEditorState: typing doesn't rebuild the bar (hidden while typing
 * anyway), only a change in what's active does. `inline`: a heading or caption, one line with no lists in it.
 */
export const FormatToolbar = memo(function FormatToolbar({ editor, refs, panel, setPanel, inline = false }: { editor: Ed; refs: RichRefs | null; panel: Panel; setPanel: (p: Panel) => void; inline?: boolean }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const p = paragraphOf(e), l = lettersOf(e);
      return {
        bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), sub: e.isActive("subscript"), sup: e.isActive("superscript"),
        marked: e.isActive("highlight") || !!l.highlight, color: l.color ?? "", highlight: l.highlight ?? "", font: l.font ?? "", math: mathOf(e) !== null, spacing: l.spacing ?? 0, size: sizeNow(e), sized: !!l.size,
        link: e.isActive("link"), term: isRef(e, "term"), lesson: isRef(e, "lesson"), language: e.isActive("phraseLanguage"),
        bulletList: e.isActive("bulletList"), orderedList: e.isActive("orderedList"),
        align: p.align ?? "", line: p.lineHeight ?? 0, in: canIndent(e, 1), out: canIndent(e, -1),
        style: e.isActive("heading") ? `h${e.getAttributes("heading").level}` : "p",
      };
    },
  });
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);
  const root = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const r = root.current?.getBoundingClientRect();
    if (panel && r) setUp(r.bottom + 330 > innerHeight && r.top > 330);
  }, [panel]);
  const line = <span className="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden />;
  const Align = ALIGN.find(([a]) => a === on.align)?.[2] ?? AlignLeft;
  const size = (n: number) => setLetters(editor, { size: Math.max(TEXT_SIZE.min, Math.min(TEXT_SIZE.max, n)) });
  return (
    <div ref={root} role="toolbar" aria-label="Text formatting" data-up={up || undefined} className="space-y-1">
      <div className="flex flex-wrap items-center gap-0.5">
        {!inline && (
          <select aria-label="Paragraph style" title="Paragraph style" className={`${pick} w-[104px]`} value={on.style} onChange={(e) => (e.target.value === "p" ? editor.chain().focus().setParagraph().run() : editor.chain().focus().setHeading({ level: Number(e.target.value[1]) as 2 }).run())}>
            <option value="p">Normal</option>
            {[2, 3, 4, 5].map((n) => <option key={n} value={`h${n}`}>Heading {n}</option>)}
          </select>
        )}
        <button type="button" aria-label={`Font: ${fontLabel(on.font)}`} title="Font" aria-expanded={panel === "font"} className={`${pick} flex w-[116px] items-center gap-1 text-left ${panel === "font" ? "bg-accent/12 text-accent" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle("font")}>
          <span className="min-w-0 flex-1 truncate">{fontLabel(on.font)}</span>
          <ChevronDown size={13} aria-hidden className="shrink-0" />
        </button>
        <span role="group" aria-label="Text size" className="flex items-center rounded-md bg-canvas">
          <B label="Smaller" onClick={() => size(on.size - (on.size > 32 ? 4 : on.size > 18 ? 2 : 1))}><AArrowDown size={16} /></B>
          <input key={on.size} aria-label="Text size in pixels" inputMode="numeric" className="h-7 w-9 rounded bg-transparent text-center text-[12.5px] tabular-nums outline-none focus:bg-white focus:ring-1 focus:ring-accent" defaultValue={on.size} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), Number(e.currentTarget.value) && size(Math.round(Number(e.currentTarget.value))))} onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n && n !== on.size) size(n); }} />
          <B label="Larger" onClick={() => size(on.size + (on.size >= 32 ? 4 : on.size >= 18 ? 2 : 1))}><AArrowUp size={16} /></B>
        </span>
        {line}
        <B label="Bold" active={on.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={15} strokeWidth={2.4} /></B>
        <B label="Italic" active={on.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={15} strokeWidth={2.2} /></B>
        <B label="Underline" active={on.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline size={15} strokeWidth={2.2} /></B>
        <B label="Strikethrough" active={on.strike} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={15} /></B>
        <B label="Text color" active={!!on.color} expanded={panel === "color"} onClick={() => toggle("color")}>
          <span className="grid justify-items-center"><Baseline size={15} /><span className="-mt-px h-[3px] w-4 rounded-full" style={{ background: on.color || "currentColor" }} /></span>
        </B>
        <B label="Highlight" active={on.marked} expanded={panel === "highlight"} onClick={() => toggle("highlight")}>
          <span className="grid justify-items-center"><Highlighter size={15} /><span className="-mt-px h-[3px] w-4 rounded-full" style={{ background: on.highlight || (on.marked ? "#fde047" : "transparent") }} /></span>
        </B>
      </div>
      <div className="flex flex-wrap items-center gap-0.5 border-t border-line pt-1">
        <B label="Align" active={!!on.align} expanded={panel === "align"} onClick={() => toggle("align")}><Align size={15} /></B>
        {!inline && (
          <>
            <B label="Bulleted list" active={on.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={15} /></B>
            <B label="Numbered list" active={on.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={15} /></B>
            <B label="Move out" disabled={!on.out} onClick={() => indent(editor, -1)}><IndentDecrease size={15} /></B>
            <B label="Move in" disabled={!on.in} onClick={() => indent(editor, 1)}><IndentIncrease size={15} /></B>
          </>
        )}
        <B label="Line height" active={!!on.line} expanded={panel === "line"} onClick={() => toggle("line")}><MoveVertical size={15} /></B>
        <B label="Letter spacing" active={!!on.spacing} expanded={panel === "spacing"} onClick={() => toggle("spacing")}><MoveHorizontal size={15} /></B>
        <B label="Subscript" active={on.sub} onClick={() => editor.chain().focus().toggleMark("subscript").run()}><SubIcon size={15} /></B>
        <B label="Superscript" active={on.sup} onClick={() => editor.chain().focus().toggleMark("superscript").run()}><SupIcon size={15} /></B>
        {line}
        <B label="Link" active={on.link && !on.term && !on.lesson} expanded={panel === "link"} onClick={() => toggle("link")}><LinkIcon size={15} /></B>
        <B label="Language" active={on.language} expanded={panel === "language"} onClick={() => toggle("language")}><Languages size={15} /></B>
        {refs && !inline && (
          <>
            <B label="Glossary term" active={on.term} onClick={() => (isRef(editor, "term") ? editor.chain().focus().unsetLink().run() : setPanel("term"))}><BookA size={15} /></B>
            <B label="Link to lesson" active={on.lesson} onClick={() => (isRef(editor, "lesson") ? editor.chain().focus().unsetLink().run() : setPanel("lesson"))}><SquareArrowRight size={15} /></B>
            <B label="Footnote" onClick={() => setPanel("note")}><Asterisk size={15} /></B>
          </>
        )}
        <B label="Formula" active={on.math} expanded={panel === "math"} onClick={() => toggle("math")}><Sigma size={15} /></B>
        {line}
        <B label="Select all the text" onClick={() => editor.chain().focus().selectAll().run()}><TextSelect size={15} /></B>
        <B label="Clear formatting" onClick={() => (clearFormatting(editor), setPanel(null))}><RemoveFormatting size={15} /></B>
      </div>
      {panel === "align" && (
        <div role="group" aria-label="Align" className={`${under} flex gap-0.5 p-1`}>
          {ALIGN.map(([a, label, Icon]) => <B key={a} label={label} active={on.align === a} onClick={() => (setAlign(editor, on.align === a ? undefined : a), setPanel(null))}><Icon size={15} /></B>)}
        </div>
      )}
      {panel === "line" && <Choices label="Line height" usual="Usual" now={on.line} values={LINE_HEIGHTS} onPick={(v) => (setLineHeight(editor, v), setPanel(null))} />}
      {panel === "spacing" && <Choices label="Letter spacing" usual="Usual" now={on.spacing} values={LETTER_SPACINGS} show={(v) => `${v > 0 ? "+" : ""}${v}`} onPick={(v) => (setLetters(editor, { spacing: v }), setPanel(null))} />}
      {panel === "color" && <ColorPanel label="Text color" now={on.color} colors={TEXT_COLORS} onPick={(c) => setLetters(editor, { color: c })} onDone={() => setPanel(null)} />}
      {panel === "highlight" && <ColorPanel label="Highlight" now={on.highlight} colors={MARKERS} onPick={(c) => (editor.chain().focus().unsetHighlight().run(), setLetters(editor, { highlight: c }))} onDone={() => setPanel(null)} />}
      {panel === "font" && <FontPanel editor={editor} refs={refs} now={on.font} onDone={() => setPanel(null)} />}
      {panel === "math" && <MathPanel editor={editor} onDone={() => setPanel(null)} />}
      {panel === "link" && <LinkPanel editor={editor} onDone={() => setPanel(null)} />}
      {panel === "lesson" && refs && <LessonLinkPanel editor={editor} lessons={refs.lessons} onDone={() => setPanel(null)} />}
      {panel === "language" && <LanguagePanel editor={editor} onDone={() => setPanel(null)} />}
      {(panel === "term" || panel === "note") && refs && <RefPanel kind={panel} editor={editor} refs={refs} onDone={() => setPanel(null)} />}
    </div>
  );
});

function Choices<T extends number>({ label, usual, now, values, show = String, onPick }: { label: string; usual: string; now: number; values: readonly T[]; show?: (v: T) => string; onPick: (v: T | undefined) => void }) {
  const item = (on: boolean) => `rounded-md px-2.5 py-1 text-[12.5px] tabular-nums ${on ? "bg-accent/12 font-semibold text-accent" : "hover:bg-black/[0.05]"}`;
  return (
    <div role="group" aria-label={label} className={`${under} flex max-w-[270px] flex-wrap gap-0.5 p-1.5`}>
      <button type="button" aria-pressed={!now} className={item(!now)} onClick={() => onPick(undefined)}>{usual}</button>
      {values.map((v) => <button key={v} type="button" aria-pressed={now === v} className={item(now === v)} onClick={() => onPick(v)}>{show(v)}</button>)}
    </div>
  );
}

/** The brand's colors first, then a few usual ones, then any other. */
function ColorPanel({ label, now, colors, onPick, onDone }: { label: string; now: string; colors: string[]; onPick: (hex: string | undefined) => void; onDone: () => void }) {
  const brand = useContext(SwatchesContext);
  const [hex, setHex] = useState(now);
  const row = (name: string, list: string[]) =>
    list.length > 0 && (
      <div role="group" aria-label={name} className="flex flex-wrap gap-1.5">
        {list.map((c) => <button key={c} type="button" aria-label={`${name} ${c}`} aria-pressed={now === c.toLowerCase()} title={c} className={`size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)] hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${now === c.toLowerCase() ? "ring-2 ring-accent ring-offset-1" : ""}`} style={{ background: c }} onClick={() => (onPick(c.toLowerCase()), onDone())} />)}
      </div>
    );
  const ok = /^#[0-9a-f]{6}$/i.test(hex);
  return (
    <div role="group" aria-label={label} className={`${under} w-[250px] space-y-2.5`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}>
      {row("Brand color", brand)}
      {row("Color", colors)}
      <form className="flex items-center gap-2" onSubmit={(e) => (e.preventDefault(), ok && (onPick(hex.toLowerCase()), onDone()))}>
        <input type="color" aria-label="Another color" className="size-8 shrink-0 cursor-pointer rounded border border-control bg-white p-0.5" value={ok ? hex : "#888888"} onChange={(e) => setHex(e.target.value)} />
        <input aria-label="Color code" className="h-8 w-full min-w-0 rounded-md border border-control px-2 text-[13px] outline-none focus:border-accent" placeholder="#0f766e" value={hex} onChange={(e) => setHex(e.target.value.trim())} />
        <button className="btn-primary h-8 px-2.5 text-[12px]" disabled={!ok}>Use</button>
      </form>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11.5px] leading-snug text-ink-3">Learners get this color, adjusted only if it would be hard to read.</p>
        <button type="button" className="btn-ghost h-7 shrink-0 px-2 text-[12px]" disabled={!now && label !== "Highlight"} onClick={() => (onPick(undefined), onDone())}>None</button>
      </div>
    </div>
  );
}

const fontLabel = (f: string) => (f === "heading" ? "Heading font" : f === "body" ? "Body font" : f ? fontName(f) : "Usual font");
/** The theme's two fonts, then any the organization has, the built-in ones and Google Fonts. The course gets the files. */
function FontPanel({ editor, refs, now, onDone }: { editor: Ed; refs: RichRefs | null; now: string; onDone: () => void }) {
  const [{ from, to }] = useState(() => editor.state.selection);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const set = (font: string | undefined) => (editor.commands.setTextSelection({ from, to }), setLetters(editor, { font }), onDone());
  const choose = async (c: FontChoice, name: string) => {
    setBusy(name);
    setError("");
    try {
      const faces = await facesOf(c, "body", 400);
      if (faces.length) refs?.addFonts?.(faces);
      set(c.family);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That font couldn't be added.");
      setBusy("");
    }
  };
  const theme = (
    <>
      {([["", "Usual font"], ["heading", "Heading font"], ["body", "Body font"]] as const).map(([id, label]) => (
        <button key={label} type="button" autoFocus={!refs?.addFonts && !id} aria-pressed={now === id} className={`${fontOption} text-[13px]`} onClick={() => set(id || undefined)}>
          <span className="flex-1">{label}</span>
          {now === id && <Check size={14} className="text-accent" aria-hidden />}
        </button>
      ))}
    </>
  );
  return (
    <div role="group" aria-label="Font" className={`${under} w-[290px] overflow-hidden !p-0`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}>
      {error && <p role="alert" className="border-b border-line px-3 py-2 text-[12.5px] text-red-700">{error}</p>}
      {refs?.addFonts ? <FontList value={now && now !== "heading" && now !== "body" ? now : undefined} busy={busy} onPick={(c, name) => void choose(c, name)} first={theme} /> : (
        <div className="p-1">
          {theme}
          {refs && <p className="px-2.5 py-2 text-[12px] text-ink-3">Other fonts are locked by the brand kit.</p>}
        </div>
      )}
    </div>
  );
}

const SYMBOLS = [["x²", "^{2}"], ["xₙ", "_{n}"], ["a⁄b", "\\frac{a}{b}"], ["√", "\\sqrt{x}"], ["×", "\\times "], ["÷", "\\div "], ["±", "\\pm "], ["≤", "\\le "], ["≥", "\\ge "], ["≠", "\\ne "], ["≈", "\\approx "], ["∑", "\\sum_{i=1}^{n} "], ["π", "\\pi "], ["Δ", "\\Delta "], ["→", "\\to "]] as const;
/** Write a formula and see it as it's typed. Starts from the selected words, or the selected formula. */
function MathPanel({ editor, onDone }: { editor: Ed; onDone: () => void }) {
  const [{ from, to, was }] = useState(() => ({ from: editor.state.selection.from, to: editor.state.selection.to, was: mathOf(editor) }));
  const [latex, setLatex] = useState(() => was ?? editor.state.doc.textBetween(from, to, " ").trim());
  const [seen, setSeen] = useState<{ html: string; error: string | null }>({ html: "", error: null });
  const input = useRef<HTMLInputElement>(null);
  const source = mathSource(latex);
  useEffect(() => {
    let live = true;
    void import("@carmia/blocks/math").then((m) => live && setSeen({ html: source ? m.mathHtml(source) : "", error: source ? m.mathError(source) : null }), () => live && setSeen({ html: "", error: "Formulas couldn't be loaded. Check your connection." }));
    return () => void (live = false);
  }, [source]);
  const add = (piece: string) => {
    const el = input.current!;
    const at = el.selectionStart ?? latex.length;
    setLatex(latex.slice(0, at) + piece + latex.slice(el.selectionEnd ?? at));
    requestAnimationFrame(() => (el.focus(), el.setSelectionRange(at + piece.length, at + piece.length)));
  };
  const save = () => {
    if (!source || seen.error) return;
    editor.chain().focus().insertContentAt({ from, to }, { type: "math", attrs: { latex: source } }).run();
    onDone();
  };
  return (
    <form className={`${under} w-[320px] space-y-2.5`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())} onSubmit={(e) => (e.preventDefault(), save())}>
      <label className="block text-[12px] font-semibold text-ink-2">
        Formula (LaTeX)
        <input ref={input} autoFocus spellCheck={false} maxLength={MAX_MATH} aria-describedby="ed-math-help" className="mt-1 w-full rounded-md border border-control bg-white px-2 py-1.5 font-mono text-[13px] font-normal outline-none focus:border-accent" value={latex} placeholder="E = mc^2" onChange={(e) => setLatex(e.target.value)} />
      </label>
      <div role="group" aria-label="Insert" className="flex flex-wrap gap-0.5">
        {SYMBOLS.map(([label, piece]) => <button key={label} type="button" aria-label={`Insert ${label}`} title={piece.trim()} className="grid h-7 min-w-8 place-items-center rounded-md px-1.5 text-[13px] hover:bg-black/[0.05] focus-visible:outline-2 focus-visible:outline-accent" onClick={() => add(piece)}>{label}</button>)}
      </div>
      <div className="grid min-h-12 place-items-center overflow-x-auto rounded-lg bg-canvas px-3 py-2 text-[18px] text-ink" role="group" aria-label="Preview">
        {seen.html ? <span dangerouslySetInnerHTML={{ __html: seen.html }} /> : <span className="text-[12.5px] text-ink-3">It shows here as you type.</span>}
      </div>
      <p id="ed-math-help" role="status" className={`text-[12px] ${seen.error ? "text-red-700" : "text-ink-3"}`}>{seen.error ?? "Next time, type it between two dollar signs: $$x^2$$"}</p>
      <div className="flex justify-between">
        <button className="btn-primary h-7 px-2.5 text-[12px]" disabled={!source || !!seen.error}>{was === null ? "Add formula" : "Change formula"}</button>
        {was !== null && <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => (editor.chain().focus().deleteRange({ from, to }).run(), onDone())}>Remove</button>}
      </div>
    </form>
  );
}

/** A web address, email or page for the selection. */
/** Sets a link's address and, for a website, where it opens. */
const linkTo = (href: string, opens: LinkOpens = "tab") => ({ href, opens: opens === "tab" ? null : opens }) as { href: string };
const OPENS: { id: LinkOpens; label: string; icon: typeof LinkIcon; about: string }[] = [
  { id: "tab", label: "New tab", icon: SquarePlus, about: "The course stays open in its own tab." },
  { id: "window", label: "New window", icon: AppWindow, about: "A smaller window over the course. Phones open a tab instead." },
  { id: "same", label: "Same tab", icon: SquareArrowRight, about: "Learners leave the course, and Back returns to it. In the preview it opens a new tab, so you keep your place." },
];

function LinkPanel({ editor, onDone }: { editor: Ed; onDone: () => void }) {
  const [{ from, to, href, was }] = useState(() => {
    const { from, to } = editor.state.selection;
    const a = editor.getAttributes("link") as { href?: string; opens?: string | null };
    return { from, to, href: String(a.href ?? ""), was: linkOpens(a.opens) };
  });
  const [url, setUrl] = useState(href.startsWith("#") ? "" : href);
  const [opens, setOpens] = useState<LinkOpens>(was);
  const group = useId();
  const full = /^(https?:|mailto:)/i.test(url.trim()) ? url.trim() : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.trim()) ? `mailto:${url.trim()}` : /^[^\s]+\.[^\s]{2,}/.test(url.trim()) ? `https://${url.trim()}` : "";
  // An email opens the learner's mail app: there's nothing to choose.
  const web = !/^mailto:/i.test(full);
  const range = () => editor.chain().focus().setTextSelection({ from, to }).extendMarkRange("link");
  return (
    <form className={`${under} w-[360px] max-w-[calc(100vw-32px)] space-y-2.5`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())} onSubmit={(e) => (e.preventDefault(), full && (range().setLink(linkTo(full, web ? opens : "tab")).run(), onDone()))}>
      <label className="block text-[12px] font-semibold text-ink-2">
        Web address or email
        <input autoFocus className="mt-1 w-full rounded-md border border-control bg-white px-2 py-1.5 text-[13px] font-normal outline-none focus:border-accent" value={url} placeholder="https://example.com" onChange={(e) => setUrl(e.target.value)} />
      </label>
      {web && (
        <fieldset>
          <legend className="mb-1 text-[12px] font-semibold text-ink-2">Opens in</legend>
          <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-canvas p-0.5">
            {OPENS.map((o) => (
              <label key={o.id} className="flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12px] font-semibold text-ink-2 hover:text-ink has-[:checked]:bg-white has-[:checked]:text-ink has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
                <input type="radio" name={group} className="sr-only" checked={opens === o.id} aria-describedby={`${group}-about`} onChange={() => setOpens(o.id)} />
                <o.icon size={13} aria-hidden /> {o.label}
              </label>
            ))}
          </div>
          <p id={`${group}-about`} className="mt-1.5 text-[11.5px] leading-snug text-ink-3">{OPENS.find((o) => o.id === opens)!.about}</p>
        </fieldset>
      )}
      <div className="flex justify-between">
        <button className="btn-primary h-7 px-2.5 text-[12px]" disabled={!full}>{href ? "Change link" : "Add link"}</button>
        {href && <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => (range().unsetLink().run(), onDone())}>Remove link</button>}
      </div>
    </form>
  );
}

const isRef = (editor: Ed, kind: "term" | "fn" | "lesson") => editor.isActive("link") && String(editor.getAttributes("link").href ?? "").startsWith(`#${kind}:`);

/** Link the selection to a glossary term (existing or new), or add a footnote after it. */
function RefPanel({ kind, editor, refs, onDone }: { kind: "term" | "note"; editor: Ed; refs: RichRefs; onDone: () => void }) {
  const { from, to } = editor.state.selection;
  const selected = editor.state.doc.textBetween(from, to, " ").trim();
  const [q, setQ] = useState(selected);
  const [text, setText] = useState("");
  const matches = refs.glossary.filter((g) => g.term.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6);
  const exact = refs.glossary.some((g) => g.term.toLowerCase() === q.trim().toLowerCase());
  const link = (id: string) => {
    editor.chain().focus().setTextSelection({ from, to }).setLink(linkTo(`#term:${id}`)).run();
    onDone();
  };
  const field = "w-full rounded-md border border-control bg-white px-2 py-1.5 text-[13px] outline-none focus:border-accent";
  return (
    <div className={`${under} w-[300px] space-y-2`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}>
      <button type="button" className="flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink" onClick={onDone}>
        <ArrowLeft size={12} /> Back
      </button>
      {kind === "term" ? (
        <>
          <label className="block text-[12px] font-semibold text-ink-2">
            Glossary term
            <input autoFocus className={`${field} mt-1`} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          {matches.length > 0 && (
            <ul className="space-y-0.5">
              {matches.map((g) => (
                <li key={g.id}>
                  <button type="button" className="w-full rounded-md px-2 py-1 text-left hover:bg-accent/10" onClick={() => link(g.id)}>
                    Link to “{g.term}”
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim() && !exact && (
            <form
              className="space-y-1.5 border-t border-line pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                const id = refs.addTerm(q.trim(), `<p>${text.trim().replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!)}</p>`);
                if (id) link(id);
              }}
            >
              <label className="block text-[12px] font-semibold text-ink-2">
                New term “{q.trim()}”: definition
                <textarea className={`${field} mt-1`} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
              </label>
              <button className="btn-primary h-7 px-2.5 text-[12px]" disabled={!text.trim()}>
                Add to glossary and link
              </button>
            </form>
          )}
        </>
      ) : (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const id = refs.addFootnote(`<p>${text.trim().replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!)}</p>`);
            if (!id) return;
            editor.chain().focus().setTextSelection(to).insertContent({ type: "text", text: "*", marks: [{ type: "link", attrs: { href: `#fn:${id}` } }] }).run();
            onDone();
          }}
        >
          <label className="block text-[12px] font-semibold text-ink-2">
            Footnote text
            <textarea autoFocus className={`${field} mt-1`} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Source, aside or clarification" />
          </label>
          <button className="btn-primary h-7 px-2.5 text-[12px]" disabled={!text.trim()}>
            Add footnote
          </button>
        </form>
      )}
    </div>
  );
}

/** Link the selection to a lesson: learners jump to it. */
function LessonLinkPanel({ editor, lessons, onDone }: { editor: Ed; lessons: { id: string; title: string }[]; onDone: () => void }) {
  const { from, to } = editor.state.selection;
  return (
    <div className={`${under} w-[300px] space-y-2`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}>
      <button type="button" className="flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink" onClick={onDone}>
        <ArrowLeft size={12} /> Back
      </button>
      <p className="text-[12px] font-semibold text-ink-2">Link to lesson</p>
      <ul className="max-h-[220px] space-y-0.5 overflow-y-auto">
        {lessons.map((l, i) => (
          <li key={l.id}>
            <button
              type="button"
              autoFocus={i === 0}
              className="w-full rounded-md px-2 py-1 text-left hover:bg-accent/10 focus-visible:bg-accent/10"
              onClick={() => (editor.chain().focus().setTextSelection({ from, to }).setLink(linkTo(`#lesson:${l.id}`)).run(), onDone())}
            >
              {i + 1}. {l.title || "Untitled lesson"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
