"use client";

/**
 * A list typed straight down: on the canvas, Enter in an item starts the next one (taking the words after the caret
 * along) and Backspace at its start joins it to the one above. Shift+Enter is a line break, and Enter inside a
 * nested list stays in that list. Each is one undo step.
 */
import { editBlockArray, setBlockField, type Y } from "@carmia/collab";
import { Fragment, type Node } from "@tiptap/pm/model";
import { getHTMLFromFragment, type Editor } from "@tiptap/react";
import { uid } from "@/lib/uid";
import { joined } from "./joined";
import { stored } from "./text-format";

export interface ItemKeys {
  /** The field's address; the caret goes to it once it's there. */
  at: string;
  split: (before: string, after: string) => void;
  /** False when there is nothing above to join. */
  join: (html: string, fromEnd: number) => boolean;
}

type Path = (string | number)[];
const address = (blockId: string, path: Path) => [blockId, ...path].join("/");

/** Where the caret goes after a split or a join: known now, but the field shows its new words only after a redraw. */
let next: { at: string; html: string; fromEnd?: number } | null = null;

export function itemKeys(doc: Y.Doc, blockId: string, field: Path, above: string | null, apply: (change: () => void) => void): ItemKeys {
  const [index, key] = field.slice(-2) as [number, string];
  const list = field.slice(0, -2);
  return {
    at: address(blockId, field),
    split: (before, after) => {
      next = { at: address(blockId, [...list, index + 1, key]), html: after };
      apply(() => {
        setBlockField(doc, blockId, field, before);
        editBlockArray(doc, blockId, list, { insert: { id: uid(), [key]: after }, at: index + 1 });
      });
    },
    join: (own, fromEnd) => {
      if (above === null) return false;
      const html = joined(above, own);
      const to = [...list, index - 1, key];
      next = { at: address(blockId, to), html, fromEnd };
      apply(() => {
        setBlockField(doc, blockId, to, html);
        editBlockArray(doc, blockId, list, { remove: index });
      });
      return true;
    },
  };
}

/** True while a split or join is waiting for this field to appear. */
export const awaitsCaret = (at: string | undefined) => at !== undefined && next?.at === at;

/** Puts the caret in this field if a split or join is waiting for it. */
export function takeCaret(editor: Editor, at: string, html: string) {
  if (next?.at !== at || next.html !== html) return;
  const { fromEnd } = next;
  next = null;
  editor.commands.focus(fromEnd === undefined ? "start" : editor.state.doc.content.size - fromEnd);
  // That waits for the next frame, and a letter typed before then would be lost or land in the item left behind.
  editor.view.focus();
}

/** The key's work, true when it's done. */
export function onItemKey(editor: Editor, keys: ItemKeys, e: KeyboardEvent): boolean {
  if (e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
  const { state } = editor;
  const { $from, empty } = state.selection;
  if ($from.depth !== 1) return false; // in a list inside the item
  if (e.key === "Backspace") return empty && $from.pos === 1 && keys.join(editor.isEmpty ? "" : stored(editor.getHTML()), state.doc.content.size - 1);
  if (e.key !== "Enter") return false;
  if (editor.isEmpty) return true; // one empty item is enough
  const { doc, selection } = state.tr.deleteSelection();
  const words = (from: number, to: number) => {
    const parts: Node[] = [];
    doc.cut(from, to).forEach((n) => void parts.push(n));
    // A caret at the edge of a paragraph leaves an empty one on that side.
    const edge = from === 0 ? parts.length - 1 : 0;
    if (parts[edge]?.content.size === 0) parts.splice(edge, 1);
    return parts.length ? stored(getHTMLFromFragment(Fragment.from(parts), state.schema)) : "";
  };
  // The next item starts with a word, not with the space before it.
  const rest = doc.textBetween(selection.from, selection.$from.end(), undefined, "\ufffc");
  const spaces = rest.length - rest.trimStart().length;
  const before = words(0, selection.from);
  const spaced = spaces > 0 || / $/.test(doc.textBetween(selection.$from.start(), selection.from));
  keys.split(spaced ? before.replace(/ *<\/p>$/, "\u00a0</p>") : before, words(selection.from + spaces, doc.content.size));
  return true;
}
