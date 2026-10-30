"use client";

import Highlight from "@tiptap/extension-highlight";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Highlighter, Italic, Link as LinkIcon, List, ListOrdered, Underline } from "lucide-react";
import { useEffect, useRef } from "react";

/**
 * Rich-text field for the RichText subset (ADR 0003). Writes HTML on every
 * change. History is off: undo/redo goes through the course's Y.UndoManager
 * so it covers every kind of edit consistently. External changes (co-editors,
 * undo) are applied whenever they differ from what this field last wrote.
 */
export function RichField({ html, onChange, className, placeholder, compact, label }: { html: string; onChange: (html: string) => void; className?: string; placeholder?: string; compact?: boolean; label?: string }) {
  const last = useRef(html);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        undoRedo: false,
        link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: "noopener noreferrer" } },
      }),
      Highlight,
      Placeholder.configure({ placeholder: placeholder ?? "Write something…" }),
    ],
    content: html,
    editorProps: { attributes: { class: `cf-rich-edit ${compact ? "cf-rich-edit--compact" : ""}`, role: "textbox", "aria-multiline": "true", "aria-label": label ?? placeholder ?? "Rich text" } },
    onUpdate: ({ editor }) => {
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
  const btn = (active: boolean) =>
    `grid size-8 place-items-center rounded-md transition focus-visible:outline-2 focus-visible:outline-accent ${active ? "bg-accent/12 text-accent" : "text-ink-2 hover:bg-black/[0.05] hover:text-ink"}`;
  return (
    <>
      <BubbleMenu editor={editor} options={{ placement: "top", offset: 10, flip: true, shift: { padding: 8 } }} className="flex items-center gap-0.5 rounded-xl border border-line bg-white p-1 text-ink-2 shadow-[0_1px_2px_rgb(16_18_24/0.06),0_10px_28px_-6px_rgb(16_18_24/0.22)]">
        <button type="button" aria-label="Bold" title="Bold" className={btn(editor.isActive("bold"))} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold size={15} strokeWidth={2.4} />
        </button>
        <button type="button" aria-label="Italic" title="Italic" className={btn(editor.isActive("italic"))} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic size={15} strokeWidth={2.2} />
        </button>
        <button type="button" aria-label="Underline" title="Underline" className={btn(editor.isActive("underline"))} onClick={() => editor.chain().focus().toggleUnderline().run()}>
          <Underline size={15} strokeWidth={2.2} />
        </button>
        <button type="button" aria-label="Highlight" title="Highlight" className={btn(editor.isActive("highlight"))} onClick={() => editor.chain().focus().toggleHighlight().run()}>
          <Highlighter size={15} />
        </button>
        <button
          type="button"
          aria-label="Link"
          title="Link"
          className={btn(editor.isActive("link"))}
          onClick={() => {
            if (editor.isActive("link")) return editor.chain().focus().unsetLink().run();
            const url = window.prompt("Link URL");
            if (url) editor.chain().focus().setLink({ href: url }).run();
          }}
        >
          <LinkIcon size={15} />
        </button>
        <span className="mx-0.5 h-5 w-px bg-line" />
        <button type="button" aria-label="Bulleted list" title="Bulleted list" className={btn(editor.isActive("bulletList"))} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          <List size={15} />
        </button>
        <button type="button" aria-label="Numbered list" title="Numbered list" className={btn(editor.isActive("orderedList"))} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
          <ListOrdered size={15} />
        </button>
      </BubbleMenu>
      <EditorContent editor={editor} className={className} />
    </>
  );
}
