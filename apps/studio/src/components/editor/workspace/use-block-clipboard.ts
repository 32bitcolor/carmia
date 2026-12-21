"use client";

/**
 * Copy, cut and paste blocks (Rise's block clipboard): Ctrl/Cmd+C, X and V on the selected block (or the blocks
 * ticked in Manage blocks), and Copy / Cut / Paste in the block menu. Works across lessons, courses and browser
 * tabs: the blocks go on the system clipboard under their own type (with plain text for other apps), and into
 * localStorage for when the browser won't let the page read the clipboard. Text editing and form fields keep
 * their own copy and paste.
 */
import { BLOCK_CLIPBOARD_TYPE, blocksToClipboard, clipboardText, deleteBlocks, parseBlockClipboard, pasteBlocks, type BlockClipboard, type Y } from "@carmia/collab";
import type { Course, Lesson } from "@carmia/schema";
import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import { isTextTarget } from "../use-course-doc";
import type { Guard } from "./use-edit-guards";

/** Same-origin fallback: other tabs of this studio read it when the system clipboard can't be read. */
const STORE = "carmia.blockClipboard";
/** Custom formats in the async clipboard API need the "web " prefix (Chromium). */
const WEB_TYPE = `web ${BLOCK_CLIPBOARD_TYPE}`;

export interface BlockClipboardActions {
  copy: (ids: string[]) => void;
  cut: (ids: string[]) => void;
  /** Paste after this block (null: at the end of the lesson). */
  paste: (afterId: string | null) => void;
}

const hostOf = (origin: string) => {
  try {
    return new URL(origin).host;
  } catch {
    return origin.slice(0, 80);
  }
};
const n = (k: number) => `${k} block${k === 1 ? "" : "s"}`;
const mod = () => (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+");

function remember(clip: BlockClipboard, text: string) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ text, data: clip }));
  } catch {
    // Storage full or off: the system clipboard still has it.
  }
}
function remembered(): { text: string; data: BlockClipboard } | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null") as { text?: string; data?: unknown } | null;
    const data = s && parseBlockClipboard(JSON.stringify(s.data));
    return data ? { text: s!.text ?? "", data } : null;
  } catch {
    return null;
  }
}

/**
 * Whether clipboard text is what we copied. Line endings can change on the way through the system clipboard
 * (Windows stores CRLF), and some browsers trim trailing whitespace.
 */
const sameText = (a: string, b: string) => a.replace(/\r\n?/g, "\n").trim() === b.replace(/\r\n?/g, "\n").trim();

/** Blocks from a paste event: our own type, else plain text that is what we last copied (the type was dropped). */
function fromEvent(e: ClipboardEvent): BlockClipboard | null {
  const dt = e.clipboardData;
  if (!dt) return null;
  const own = parseBlockClipboard(dt.getData(BLOCK_CLIPBOARD_TYPE));
  if (own) return own;
  const last = remembered();
  return last && sameText(dt.getData("text/plain"), last.text) ? last.data : null;
}

/** Blocks from the async clipboard (menu Paste); the stored copy when the browser won't let us read it. */
async function fromSystem(): Promise<BlockClipboard | null | "other"> {
  const last = remembered();
  try {
    if (navigator.clipboard?.read) {
      for (const item of await navigator.clipboard.read()) {
        if (item.types.includes(WEB_TYPE)) {
          const c = parseBlockClipboard(await (await item.getType(WEB_TYPE)).text());
          if (c) return c;
        }
        if (item.types.includes("text/plain")) {
          const text = await (await item.getType("text/plain")).text();
          const own = parseBlockClipboard(text);
          if (own) return own;
          if (last && sameText(text, last.text)) return last.data;
          return last ? "other" : null;
        }
      }
      return last?.data ?? null;
    }
  } catch {
    // Not allowed (Firefox, Safari, or permission denied): fall back to this browser's last copy.
  }
  return last?.data ?? null;
}

/** Put blocks on the system clipboard outside a copy event (menu Copy). */
async function writeSystem(clip: BlockClipboard, text: string) {
  const json = JSON.stringify(clip);
  try {
    if (typeof ClipboardItem !== "undefined" && (ClipboardItem as unknown as { supports?: (type: string) => boolean }).supports?.(WEB_TYPE)) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), [WEB_TYPE]: new Blob([json], { type: BLOCK_CLIPBOARD_TYPE }) })]);
      return;
    }
    await navigator.clipboard.writeText(text);
  } catch {
    // Not allowed: the stored copy still pastes in this browser.
  }
}

export function useBlockClipboard({
  doc,
  liveCourse,
  lesson,
  selectedId,
  managed,
  enabled,
  safe,
  step,
  notify,
  fail,
  select,
  setManaged,
}: {
  doc: Y.Doc;
  liveCourse: RefObject<Course | null>;
  lesson: Lesson | undefined;
  selectedId: string | null;
  managed: Set<string> | null;
  /** Off when read-only, on the banks or glossary page, or while preview, the scenario map or canvas editor is open. */
  enabled: boolean;
  safe: Guard;
  step: Guard;
  notify: (text: string, ms?: number) => void;
  fail: (e: unknown) => void;
  select: (id: string | null) => void;
  setManaged: (ids: Set<string> | null) => void;
}) {
  const lessonId = lesson?.id;
  const live = useRef({ lesson, selectedId, managed, enabled });
  live.current = { lesson, selectedId, managed, enabled };

  /** The copy for these blocks: JSON for Carmia, text for everything else. Null (and a toast) if none are left. */
  const build = useCallback(
    (ids: string[]) => {
      const course = liveCourse.current;
      if (!course || !ids.length) return null;
      try {
        const clip = blocksToClipboard(course, ids, location.origin);
        const text = clipboardText(clip);
        remember(clip, text);
        return { clip, text };
      } catch (e) {
        fail(e);
        return null;
      }
    },
    [liveCourse, fail],
  );

  const removeCut = useCallback(
    (ids: string[]) => {
      const L = live.current.lesson;
      const after = L?.blocks[L.blocks.findIndex((b) => ids.includes(b.id)) + ids.length]?.id ?? null;
      step(safe(() => deleteBlocks(doc, ids)))();
      if (live.current.managed) setManaged(new Set());
      else select(after);
      notify(`Cut ${n(ids.length)}. ${mod()}V pastes ${ids.length === 1 ? "it" : "them"} here or in another course; ${mod()}Z undoes.`, 5000);
    },
    [doc, safe, step, notify, select, setManaged],
  );

  const apply = useCallback(
    (clip: BlockClipboard, afterId: string | null) => {
      const L = live.current.lesson;
      if (!L) return;
      if (clip.source.origin && clip.source.origin !== location.origin)
        return fail(new Error(`These blocks were copied from another Carmia (${hostOf(clip.source.origin)}), so their images and links wouldn't work here. Export that course as JSON and import it instead.`));
      const i = afterId ? L.blocks.findIndex((b) => b.id === afterId) : -1;
      const at = i >= 0 ? i + 1 : L.blocks.length;
      let result: ReturnType<typeof pasteBlocks> | null = null;
      step(safe(() => void (result = pasteBlocks(doc, clip, L.id, at))))();
      const r = result as ReturnType<typeof pasteBlocks> | null;
      if (!r) return;
      if (live.current.managed) setManaged(new Set(r.ids));
      else select(r.ids[0] ?? null);
      requestAnimationFrame(() => document.querySelector(`[data-block-id="${CSS.escape(r.ids[0] ?? "")}"]`)?.scrollIntoView({ block: "nearest" }));
      const from = clip.source.courseId === liveCourse.current?.id ? "" : ` from “${clip.source.courseTitle}”`;
      notify([`Pasted ${n(r.ids.length)}${from}.`, ...r.notes].join(" "), r.notes.length ? 8000 : 3500);
    },
    [doc, liveCourse, safe, step, notify, fail, select, setManaged],
  );

  const actions: BlockClipboardActions | null = useMemo(() => {
    if (!lessonId) return null;
    return {
      copy: (ids) => {
        const b = build(ids);
        if (!b) return;
        void writeSystem(b.clip, b.text);
        notify(`Copied ${n(ids.length)}. ${mod()}V pastes ${ids.length === 1 ? "it" : "them"} into any lesson or course.`);
      },
      cut: (ids) => {
        const b = build(ids);
        if (!b) return;
        void writeSystem(b.clip, b.text);
        removeCut(ids);
      },
      paste: (afterId) => {
        void fromSystem().then((c) => {
          if (c === "other") fail(new Error(`The clipboard doesn't hold blocks. Copy a block first (select it and press ${mod()}C).`));
          else if (!c) fail(new Error(`Nothing to paste yet. Copy a block first (select it and press ${mod()}C).`));
          else apply(c, afterId);
        });
      },
    };
  }, [lessonId, build, removeCut, apply, notify, fail]);

  // The keyboard: the browser's own copy, cut and paste events, so the clipboard is written and read without a
  // permission prompt. Keydown is a fallback for browsers that don't send paste outside editable content.
  useEffect(() => {
    if (!actions) return;
    /** The blocks the shortcut acts on, or null when it belongs to text or a field. */
    const targets = (e: Event): string[] | null => {
      const { enabled, managed, selectedId, lesson } = live.current;
      if (!enabled || !lesson || isTextTarget(e.target) || isTextTarget(document.activeElement)) return null;
      if ((document.activeElement as HTMLElement | null)?.closest?.('[role="dialog"], [role="menu"]')) return null;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return null; // copying selected words
      if (managed) return lesson.blocks.filter((b) => managed.has(b.id)).map((b) => b.id);
      return selectedId && lesson.blocks.some((b) => b.id === selectedId) ? [selectedId] : [];
    };
    const afterOf = (ids: string[]) => {
      const L = live.current.lesson!;
      const last = [...L.blocks].reverse().find((b) => ids.includes(b.id));
      return last?.id ?? null;
    };
    let handled = false;
    const onCopy = (e: ClipboardEvent, cut: boolean) => {
      const ids = targets(e);
      if (!ids?.length || !e.clipboardData) return;
      const b = build(ids);
      if (!b) return;
      e.preventDefault();
      handled = true;
      e.clipboardData.setData(BLOCK_CLIPBOARD_TYPE, JSON.stringify(b.clip));
      e.clipboardData.setData("text/plain", b.text);
      if (cut) removeCut(ids);
      else notify(`Copied ${n(ids.length)}. ${mod()}V pastes ${ids.length === 1 ? "it" : "them"} into any lesson or course.`);
    };
    const copy = (e: ClipboardEvent) => onCopy(e, false);
    const cut = (e: ClipboardEvent) => onCopy(e, true);
    const paste = (e: ClipboardEvent) => {
      const ids = targets(e);
      if (!ids) return;
      const clip = fromEvent(e);
      handled = true; // whatever it held, the paste event came: no fallback
      if (!clip) return;
      e.preventDefault();
      apply(clip, ids.length ? afterOf(ids) : null);
    };
    const key = (e: KeyboardEvent) => {
      // Esc in a block's text leaves the text with the block still selected, ready for Ctrl/Cmd+C, X or V.
      // ProseMirror marks every Esc as handled (prosemirror-view's captureKeyDown), so defaultPrevented only means
      // "someone else used it" outside a rich-text field. Popovers inside one stop Esc before it gets here.
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (e.key === "Escape" && t?.isContentEditable && live.current.enabled && (!e.defaultPrevented || t.closest(".ProseMirror"))) {
        const block = t.closest<HTMLElement>(".ed-block");
        if (block) return void block.focus({ preventScroll: true });
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (k !== "c" && k !== "x" && k !== "v") return;
      const ids = targets(e);
      if (!ids || (k !== "v" && !ids.length)) return;
      handled = false;
      // If the browser sends no clipboard event for this key (Safari outside editable content), do it ourselves.
      setTimeout(() => {
        if (handled) return;
        if (k === "v") {
          const last = remembered();
          if (last) apply(last.data, ids.length ? afterOf(ids) : null);
        } else (k === "c" ? actions.copy : actions.cut)(ids);
      }, 0);
    };
    document.addEventListener("copy", copy);
    document.addEventListener("cut", cut);
    document.addEventListener("paste", paste);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", cut);
      document.removeEventListener("paste", paste);
      window.removeEventListener("keydown", key);
    };
  }, [actions, build, removeCut, apply, notify]);

  return actions;
}
