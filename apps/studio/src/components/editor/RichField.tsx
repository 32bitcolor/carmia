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
  const btn = (active: boolean) => `grid size-7 place-items-center rounded-md transition ${active ? "bg-white/20 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`;
  return (
    <>
      <BubbleMenu editor={editor} className="flex items-center gap-0.5 rounded-lg bg-[#16181d] p-1 shadow-lg">
        <button type="button" aria-label="Bold" className={btn(editor.isActive("bold"))} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold size={14} />
        </button>
        <button type="button" aria-label="Italic" className={btn(editor.isActive("italic"))} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic size={14} />
        </button>
        <button type="button" aria-label="Underline" className={btn(editor.isActive("underline"))} onClick={() => editor.chain().focus().toggleUnderline().run()}>
          <Underline size={14} />
        </button>
        <button type="button" aria-label="Highlight" className={btn(editor.isActive("highlight"))} onClick={() => editor.chain().focus().toggleHighlight().run()}>
          <Highlighter size={14} />
        </button>
        <button
          type="button"
          aria-label="Link"
          className={btn(editor.isActive("link"))}
          onClick={() => {
            if (editor.isActive("link")) return editor.chain().focus().unsetLink().run();
            const url = window.prompt("Link URL");
            if (url) editor.chain().focus().setLink({ href: url }).run();
          }}
        >
          <LinkIcon size={14} />
        </button>
        <span className="mx-0.5 h-4 w-px bg-white/20" />
        <button type="button" aria-label="Bulleted list" className={btn(editor.isActive("bulletList"))} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          <List size={14} />
        </button>
        <button type="button" aria-label="Numbered list" className={btn(editor.isActive("orderedList"))} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
          <ListOrdered size={14} />
        </button>
      </BubbleMenu>
      <EditorContent editor={editor} className={className} />
    </>
  );
}
