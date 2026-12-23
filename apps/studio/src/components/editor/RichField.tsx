"use client";

import Highlight from "@tiptap/extension-highlight";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { ArrowLeft, BookA, Bold, Highlighter, Italic, Languages, Link as LinkIcon, List, ListOrdered, SquareArrowRight, Underline } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { withoutPastedLanguages } from "@/lib/pasted-languages";
import { LanguagePanel, PhraseLanguage } from "./phrase-language";
import { useRichRefs, type RichRefs } from "./rich-refs";

/**
 * Rich-text field for the RichText subset (ADR 0003). Writes HTML on every
 * change. History is off: undo/redo goes through the course's Y.UndoManager
 * so it covers every kind of edit consistently. External changes (co-editors,
 * undo) are applied whenever they differ from what this field last wrote.
 */
export function RichField({ html, onChange, className, placeholder, compact, label }: { html: string; onChange: (html: string) => void; className?: string; placeholder?: string; compact?: boolean; label?: string }) {
  const last = useRef(html);
  // Set once the author has been in this field: until then, updates are only the editor normalizing its input.
  const touched = useRef(false);
  const refs = useRichRefs();
  const [panel, setPanel] = useState<Panel>(null);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        undoRedo: false,
        // No empty paragraph appended after lists: it changed the text just by opening a course.
        trailingNode: false,
        // #term:ID and #fn:ID are glossary and footnote references. Links are stored bare: the player
        // adds target and rel to web links when it renders them.
        link: { openOnClick: false, autolink: true, HTMLAttributes: { target: null, rel: null }, isAllowedUri: (url, ctx) => /^#(term|fn|lesson):[\w-]+$/.test(url) || ctx.defaultValidate(url) },
      }),
      Highlight,
      PhraseLanguage,
      Placeholder.configure({ placeholder: placeholder ?? "Write something…" }),
    ],
    content: html,
    editorProps: { transformPastedHTML: withoutPastedLanguages, attributes: { class: `cf-rich-edit ${compact ? "cf-rich-edit--compact" : ""}`, role: "textbox", "aria-multiline": "true", "aria-label": label ?? placeholder ?? "Rich text" } },
    onFocus: () => {
      touched.current = true;
    },
    onUpdate: ({ editor }) => {
      // Only the author's edits are saved, never the editor normalizing text it was handed.
      if (!touched.current) return;
      const out = editor.isEmpty ? "" : editor.getHTML();
      last.current = out;
      onChange(out);
    },
  });

  useEffect(() => {
    if (!editor || html === last.current) return;
    last.current = html;
    const { from, to } = editor.state.selection;
    editor.commands.setContent(html || "", { emitUpdate: false });
    if (editor.isFocused) editor.commands.setTextSelection({ from: Math.min(from, editor.state.doc.content.size), to: Math.min(to, editor.state.doc.content.size) });
  }, [html, editor]);

  if (!editor) return <div className={className} />;
  return (
    <>
      <BubbleMenu editor={editor} appendTo={() => document.body} options={{ placement: "top", offset: 10, flip: true, shift: { padding: 8 }, strategy: "fixed" }} className="relative z-50 flex items-center gap-0.5 rounded-xl border border-line bg-white p-1 text-ink-2 shadow-[0_1px_2px_rgb(16_18_24/0.06),0_10px_28px_-6px_rgb(16_18_24/0.22)]">
        <FormatToolbar editor={editor} refs={refs} panel={panel} setPanel={setPanel} />
      </BubbleMenu>
      <EditorContent editor={editor} className={className} />
    </>
  );
}

/** What the toolbar has open under it. */
type Panel = null | "term" | "note" | "lesson" | "language";

export type Ed = NonNullable<ReturnType<typeof useEditor>>;
const btn = (active: boolean) =>
  `grid size-8 place-items-center rounded-md transition focus-visible:outline-2 focus-visible:outline-accent ${active ? "bg-accent/12 text-accent" : "text-ink-2 hover:bg-black/[0.05] hover:text-ink"}`;

/**
 * The selection toolbar's buttons. Memoized, and the active states come from useEditorState: typing
 * doesn't rebuild the toolbar (hidden while typing anyway), only a change in what's active does.
 */
const FormatToolbar = memo(function FormatToolbar({ editor, refs, panel, setPanel }: { editor: Ed; refs: RichRefs | null; panel: Panel; setPanel: (p: Panel) => void }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      highlight: e.isActive("highlight"),
      link: e.isActive("link"),
      term: isRef(e, "term"),
      lesson: isRef(e, "lesson"),
      language: e.isActive("phraseLanguage"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
    }),
  });
  return (
    <>
        <button type="button" aria-label="Bold" title="Bold" className={btn(on.bold)} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold size={15} strokeWidth={2.4} />
        </button>
        <button type="button" aria-label="Italic" title="Italic" className={btn(on.italic)} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic size={15} strokeWidth={2.2} />
        </button>
        <button type="button" aria-label="Underline" title="Underline" className={btn(on.underline)} onClick={() => editor.chain().focus().toggleUnderline().run()}>
          <Underline size={15} strokeWidth={2.2} />
        </button>
        <button type="button" aria-label="Highlight" title="Highlight" className={btn(on.highlight)} onClick={() => editor.chain().focus().toggleHighlight().run()}>
          <Highlighter size={15} />
        </button>
        <button
          type="button"
          aria-label="Link"
          title="Link"
          className={btn(on.link)}
          onClick={() => {
            if (editor.isActive("link")) return editor.chain().focus().unsetLink().run();
            const url = window.prompt("Link URL");
            if (url) editor.chain().focus().setLink({ href: url }).run();
          }}
        >
          <LinkIcon size={15} />
        </button>
        <button type="button" aria-label="Language" title="Language of this phrase" aria-expanded={panel === "language"} className={btn(on.language)} onClick={() => setPanel(panel === "language" ? null : "language")}>
          <Languages size={15} />
        </button>
        {refs && (
          <>
            <button
              type="button"
              aria-label="Glossary term"
              title="Glossary term"
              className={btn(on.term)}
              onClick={() => (isRef(editor, "term") ? editor.chain().focus().unsetLink().run() : setPanel("term"))}
            >
              <BookA size={15} />
            </button>
            <button
              type="button"
              aria-label="Link to lesson"
              title="Link to lesson"
              className={btn(on.lesson)}
              onClick={() => (isRef(editor, "lesson") ? editor.chain().focus().unsetLink().run() : setPanel("lesson"))}
            >
              <SquareArrowRight size={15} />
            </button>
            <button type="button" aria-label="Footnote" title="Footnote" className={`${btn(false)} text-[13px] font-bold`} onClick={() => setPanel("note")}>
              <sup>1</sup>
            </button>
          </>
        )}
        <span className="mx-0.5 h-5 w-px bg-line" />
        <button type="button" aria-label="Bulleted list" title="Bulleted list" className={btn(on.bulletList)} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          <List size={15} />
        </button>
        <button type="button" aria-label="Numbered list" title="Numbered list" className={btn(on.orderedList)} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
          <ListOrdered size={15} />
        </button>
        {panel === "lesson" && refs && <LessonLinkPanel editor={editor} lessons={refs.lessons} onDone={() => setPanel(null)} />}
        {panel === "language" && <LanguagePanel editor={editor} onDone={() => setPanel(null)} />}
        {(panel === "term" || panel === "note") && refs && <RefPanel kind={panel} editor={editor} refs={refs} onDone={() => setPanel(null)} />}
    </>
  );
});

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
    editor.chain().focus().setTextSelection({ from, to }).setLink({ href: `#term:${id}` }).run();
    onDone();
  };
  const field = "w-full rounded-md border border-control bg-white px-2 py-1.5 text-[13px] outline-none focus:border-accent";
  return (
    <div className="absolute left-0 top-full z-10 mt-1.5 w-[300px] space-y-2 rounded-xl border border-line bg-white p-3 text-[13px] shadow-[0_10px_28px_-6px_rgb(16_18_24/0.25)]" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}>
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

/** Link the selection to a lesson (Rise's lesson links): learners jump to it. */
function LessonLinkPanel({ editor, lessons, onDone }: { editor: Ed; lessons: { id: string; title: string }[]; onDone: () => void }) {
  const { from, to } = editor.state.selection;
  return (
    <div className="absolute left-0 top-full z-10 mt-1.5 w-[300px] space-y-2 rounded-xl border border-line bg-white p-3 text-[13px] shadow-[0_10px_28px_-6px_rgb(16_18_24/0.25)]" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}>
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
              onClick={() => (editor.chain().focus().setTextSelection({ from, to }).setLink({ href: `#lesson:${l.id}` }).run(), onDone())}
            >
              {i + 1}. {l.title || "Untitled lesson"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
