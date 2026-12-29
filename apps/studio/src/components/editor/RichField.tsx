"use client";

import Highlight from "@tiptap/extension-highlight";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { hasMarkup, plainWords } from "@carmia/schema/text-style";
import { useEffect, useRef, useState } from "react";
import { withoutPastedLanguages } from "@/lib/pasted-languages";
import { FormatToolbar, type Panel } from "./FormatToolbar";
import { awaitsCaret, onItemKey, takeCaret, type ItemKeys } from "./item-keys";
import { KeepCaret } from "./keep-caret";
import { PhraseLanguage } from "./phrase-language";
import { useRichRefs } from "./rich-refs";
import { InlineMath, Letters, LinkOpensIn, Paragraphs, stored, Subscript, Superscript, withoutPastedLook } from "./text-format";

/** On the canvas the bar keeps to the page area, never over the lesson list or the settings. */
const inCanvas = ({ elements }: { elements: { reference: unknown } }) => {
  const field = (elements.reference as { contextElement?: Element }).contextElement ?? document.activeElement;
  const canvas = field?.closest("main");
  return { padding: 8, ...(canvas && canvas.clientWidth > 560 && { boundary: canvas }) };
};

/**
 * A place of its own for this field's bar, outside the canvas (which clips). The editor library leaves the bar open
 * while focus is inside the bar's parent, so the parent must hold nothing else: in the body itself, the bar stayed
 * open whatever was clicked.
 */
function useBarHost() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.className = "ed-textbar";
    el.hidden = true;
    document.body.append(el);
    setHost(el);
    return () => el.remove();
  }, []);
  return host;
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A heading's words as the editor holds them: one paragraph (its style is the heading's alignment). */
const toEditor = (s: string) => (!s ? "" : !hasMarkup(s) ? `<p>${escape(s)}</p>` : /^<p[\s>]/.test(s) ? s : `<p>${s}</p>`);
/** …and back: plain words when nothing in them is formatted. */
function fromEditor(html: string): string {
  const all = html.replace(/<\/p>\s*<p[^>]*>/g, " ");
  const inner = all.replace(/^<p>([\s\S]*)<\/p>$/, "$1");
  return hasMarkup(inner) ? inner : plainWords(`<p>${inner}</p>`);
}

/**
 * Rich-text field for the RichText subset (ADR 0003). Writes HTML on every
 * change. History is off: undo/redo goes through the course's Y.UndoManager
 * so it covers every kind of edit consistently. External changes (co-editors,
 * undo) are applied whenever they differ from what this field last wrote.
 */
export function RichField({ html: given, onChange, className, placeholder, compact, label, inline = false, item }: { html: string; onChange: (html: string) => void; className?: string; placeholder?: string; compact?: boolean; label?: string; /** A heading, name or caption: one line, plain words until some are formatted. */ inline?: boolean; /** One of a list's items on the canvas. */ item?: unknown }) {
  const html = inline ? toEditor(given) : given;
  const last = useRef(html);
  // Set once the author has been in this field: until then, updates are only the editor normalizing its input.
  const touched = useRef(false);
  const refs = useRichRefs();
  const [panel, setPanel] = useState<Panel>(null);
  const bar = useBarHost();
  const keys = useRef<{ editor?: Editor; item?: ItemKeys }>({});
  const itemAt = (item as ItemKeys | undefined)?.at;
  const editor = useEditor({
    // An item just started with Enter is ready for the very next key. Never so on the server, where nothing is typed.
    immediatelyRender: awaitsCaret(itemAt),
    extensions: [
      StarterKit.configure({
        heading: inline ? false : { levels: [2, 3, 4, 5] },
        ...(inline && { bulletList: false, orderedList: false, listItem: false, listKeymap: false, hardBreak: false }),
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
      KeepCaret,
      PhraseLanguage,
      Letters,
      LinkOpensIn,
      InlineMath,
      Paragraphs,
      Subscript,
      Superscript,
      Placeholder.configure({ placeholder: placeholder ?? "Write something…" }),
    ],
    content: html,
    editorProps: {
      transformPastedHTML: (h) => withoutPastedLook(withoutPastedLanguages(h)),
      // One line: Enter is done, and a pasted break is a space.
      handleKeyDown: (_, e) => (inline ? e.key === "Enter" : !!(keys.current.item && keys.current.editor) && onItemKey(keys.current.editor, keys.current.item, e)),
      ...(inline && { transformPastedText: (s: string) => s.replace(/\s+/g, " ") }),
      attributes: { class: `cf-rich-edit ${compact ? "cf-rich-edit--compact" : ""}`, role: "textbox", "aria-multiline": String(!inline), "aria-label": label ?? placeholder ?? "Rich text" } },
    onFocus: () => {
      touched.current = true;
    },
    onUpdate: ({ editor }) => {
      // Only the author's edits are saved, never the editor normalizing text it was handed.
      if (!touched.current) return;
      const out = editor.isEmpty ? "" : stored(editor.getHTML());
      last.current = out;
      onChange(inline ? fromEditor(out) : out);
    },
  });

  useEffect(() => {
    if (!editor || html === last.current) return;
    last.current = html;
    const { from, to } = editor.state.selection;
    editor.commands.setContent(html || "", { emitUpdate: false });
    if (editor.isFocused) editor.commands.setTextSelection({ from: Math.min(from, editor.state.doc.content.size), to: Math.min(to, editor.state.doc.content.size) });
  }, [html, editor]);

  useEffect(() => {
    keys.current = { editor: editor ?? undefined, item: item as ItemKeys | undefined };
  });
  useEffect(() => {
    // After every redraw: joining an empty item leaves the words above as they were.
    if (editor && itemAt) takeCaret(editor, itemAt, html);
  });

  // The bar belongs to this text: press or focus anything outside the two, and it's gone.
  useEffect(() => {
    if (!editor || !bar) return;
    const on = (e: Event) => {
      const at = e.target as Node;
      const mine = editor.view.dom.contains(at) || bar.contains(at);
      // Escape puts it away while the words stay selected; the next key or press brings it back.
      bar.hidden = !mine || (e.type === "keydown" && (e as KeyboardEvent).key === "Escape" && !bar.contains(at));
      if (!mine) setPanel(null);
    };
    document.addEventListener("pointerdown", on, true);
    document.addEventListener("focusin", on, true);
    document.addEventListener("keydown", on, true);
    return () => {
      document.removeEventListener("pointerdown", on, true);
      document.removeEventListener("focusin", on, true);
      document.removeEventListener("keydown", on, true);
    };
  }, [editor, bar]);

  if (!editor) return <div className={className} />;
  return (
    <>
      {bar && <BubbleMenu editor={editor} appendTo={() => bar} options={{ placement: "bottom", offset: 10, flip: { padding: { top: 60, bottom: 8 } }, shift: inCanvas, strategy: "fixed" }} className="ed-textbar__bar relative z-50 max-w-[min(640px,calc(100vw-16px))] rounded-xl border border-line bg-panel p-1 text-ink-2 shadow-[0_1px_2px_rgb(16_18_24/0.06),0_10px_28px_-6px_rgb(16_18_24/0.22)]">
        <FormatToolbar editor={editor} refs={refs} panel={panel} setPanel={setPanel} inline={inline} />
      </BubbleMenu>}
      <EditorContent editor={editor} className={className} />
    </>
  );
}
