"use client";

/** The lesson canvas's block actions: insert, move, duplicate, delete, file drops with uploads, templates, links. */
import { addBlock, deleteBlock, duplicateBlock, moveBlock, setBlockField, type Y } from "@carmia/collab";
import { BLOCK_CATALOG, starterBlock, type Block, type BlockInput, type BlockType, type Course, type Lesson } from "@carmia/schema";
import { useCallback, useMemo, useRef, useState, type RefObject } from "react";
import { isFileBlock, mediaKind, uploadForBlock, wrongFile, type FileBlock } from "@/lib/upload";
import type { CanvasActions, Upload } from "../LessonCanvas";
import { droppedBlock, STARTER_IMAGE_SRC, titleFromName } from "../dropped-media";
import type { Starters } from "../MediaStarter";
import type { Guard } from "./use-edit-guards";

type LiveLesson = RefObject<Lesson | undefined>;

/** Save blocks as an organization-wide template (asks for a name). */
export function useSaveTemplate(liveLesson: LiveLesson, show: (text: string, ms?: number) => void, fail: (e: unknown) => void) {
  return useCallback(
    (blocks: Block[], lessonTitle?: string) => {
      const name = window.prompt("Template name", blocks.length === 1 ? BLOCK_CATALOG[blocks[0]!.type].label : (lessonTitle ?? liveLesson.current?.title ?? ""));
      if (!name?.trim()) return;
      fetch("/api/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, blocks }) })
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error ?? "Couldn't save the template.");
          show(`Saved “${d.name}” to templates`, 3000);
        })
        .catch(fail);
    },
    [liveLesson, show, fail],
  );
}

export function useBlockActions({
  doc,
  lessonKey,
  liveLesson,
  safe,
  step,
  fail,
  show,
  select,
  saveTemplate,
}: {
  doc: Y.Doc;
  /** The open lesson's id: the actions are rebuilt only when it changes. */
  lessonKey: string | undefined;
  liveLesson: LiveLesson;
  safe: Guard;
  step: Guard;
  fail: (e: unknown) => void;
  show: (text: string, ms?: number) => void;
  select: (id: string | null) => void;
  saveTemplate: (blocks: Block[], lessonTitle?: string) => void;
}) {
  /** Files uploading into blocks (dropped onto the lesson or onto a media block), by block id. */
  const [uploads, setUploads] = useState<Record<string, Upload>>({});

  /** A block as the document has it right now. */
  const blockNow = useCallback((id: string) => (doc.getMap("course").toJSON() as Course).lessons.flatMap((l) => l.blocks).find((x) => x.id === id), [doc]);
  const running = useRef(new Map<string, AbortController>());

  /**
   * Upload `file` into block `id` with progress on the block, then put it in with `apply` (as an undo step, or not).
   * Resolves with what went wrong, or null: also when it was canceled, or the block was deleted meanwhile.
   */
  const uploadInto = useCallback(
    async (id: string, file: File, type: FileBlock, apply: (fill: () => void) => void): Promise<{ error?: string; canceled?: boolean }> => {
      const stop = new AbortController();
      running.current.get(id)?.abort();
      running.current.set(id, stop);
      const progress = (p: number) => setUploads((u) => ({ ...u, [id]: { name: file.name, progress: p } }));
      progress(0);
      try {
        const media = await uploadForBlock(type, file, progress, stop.signal);
        if (stop.signal.aborted) return { canceled: true };
        apply(() => {
          const b = blockNow(id);
          if (!b) return; // deleted while it uploaded
          const set = (field: string, value: unknown) => setBlockField(doc, id, ["content", field], value);
          const old = b.content as { title?: string };
          if (type === "image") {
            const current = b.type === "image" ? b.content.image : undefined;
            const fresh = !current?.src || current.src === STARTER_IMAGE_SRC;
            set("image", { ...current, src: media.src, width: media.width, height: media.height, alt: fresh ? "" : (current?.alt ?? ""), decorative: current?.decorative ?? false, focal: { x: 0.5, y: 0.5 } });
          } else if (type === "attachment") {
            set("file", { src: media.src, name: media.name, size: media.size, type: media.type });
            // The starter's words are about a file that isn't this one.
            const starter = starterBlock("attachment").content as { title: string; description: string };
            if (!old.title || old.title === starter.title) set("title", titleFromName(file.name));
            if ((b.content as { description?: string }).description === starter.description) set("description", undefined);
          } else if (type === "storyline") {
            set("package", { src: media.src, name: media.name, size: media.size });
            if (!old.title) set("title", titleFromName(file.name));
          } else {
            if (type === "video") set("source", "file");
            set("src", media.src);
            if (!old.title) set("title", titleFromName(file.name));
          }
        });
        return {};
      } catch (e) {
        if (stop.signal.aborted) return { canceled: true };
        return { error: e instanceof Error ? e.message : "The upload failed." };
      } finally {
        if (running.current.get(id) === stop) {
          running.current.delete(id);
          setUploads(({ [id]: _, ...rest }) => rest);
        }
      }
    },
    [doc, blockNow],
  );
  const cancelUpload = useCallback((id: string) => running.current.get(id)?.abort(), []);

  // What an empty block on the canvas uses to fill itself (see MediaStarter): one undo step each.
  const starters: Starters = useMemo(
    () => ({
      upload: async (id, type, file) => wrongFile(type, file) ?? (await uploadInto(id, file, type, (fill) => step(safe(() => doc.transact(fill)))())).error ?? null,
      link: (id, type, url) =>
        step(
          safe(() =>
            doc.transact(() => {
              if (type === "video") setBlockField(doc, id, ["content", "source"], "embed");
              setBlockField(doc, id, ["content", type === "video" ? "src" : "url"], url);
            }),
          ),
        )(),
      select,
    }),
    [doc, safe, step, select, uploadInto],
  );

  // Built once per lesson (not per change): the latest lesson is read when an action runs, so the canvas
  // and its memoized blocks don't re-render on every keystroke.
  const actions: CanvasActions | null = useMemo(() => {
    if (!lessonKey) return null;
    const L = () => liveLesson.current!;
    return {
      insert: step(safe((type: BlockType, index: number) => {
        // A starter block takes the course's defaults for its type (variant and style).
        const id = addBlock(doc, L().id, starterBlock(type), index, "replace");
        select(id);
      })),
      move: step(safe((id: string, to: number) => moveBlock(doc, id, L().id, to))),
      duplicate: step(safe((id: string) => select(duplicateBlock(doc, id)))),
      remove: step(safe((id: string) => {
        cancelUpload(id);
        const i = L().blocks.findIndex((b) => b.id === id);
        deleteBlock(doc, id);
        select(L().blocks[i + 1]?.id ?? L().blocks[i - 1]?.id ?? null);
      })),
      // A file dropped onto a block that holds one replaces its file (one undo step once it's in).
      dropMedia: (id: string, file: File) => {
        const b = L().blocks.find((x) => x.id === id);
        if (!b || !isFileBlock(b.type)) return;
        const wrong = wrongFile(b.type, file);
        if (wrong) return fail(new Error(`${file.name}: ${wrong}`));
        void uploadInto(id, file, b.type, (fill) => step(safe(() => doc.transact(fill)))()).then(({ error }) => error && fail(new Error(`${file.name}: ${error}`)));
      },
      cancelUpload,
      // Files dropped between blocks: a block for each, in order, as one undo step; each fills in as its upload finishes.
      dropFiles: (files: File[], index: number) => {
        const items = files.flatMap((f) => {
          const m = mediaKind(f);
          return m ? [{ f, kind: m.kind }] : [];
        });
        if (!items.length) return fail(new Error("Drop images, videos (MP4, WebM) or audio files (MP3, M4A, OGG, WAV)."));
        const ids: string[] = [];
        step(
          safe(() =>
            doc.transact(() => {
              items.forEach(({ f, kind }, i) => ids.push(addBlock(doc, L().id, droppedBlock(kind, f.name), index + i, "replace")));
            }),
          ),
        )();
        if (!ids.length) return;
        select(ids[0]!);
        if (items.length < files.length) fail(new Error(`${files.length - items.length} file${files.length - items.length === 1 ? " isn't" : "s aren't"} an image, video or audio file and ${files.length - items.length === 1 ? "was" : "were"} skipped.`));
        setUploads((u) => ({ ...u, ...Object.fromEntries(ids.map((id, i) => [id, { name: items[i]!.f.name, progress: 0 }])) }));
        // One at a time, in order (the server isn't flooded, and the first block is ready first).
        void (async () => {
          for (let i = 0; i < ids.length; i++) {
            // Filling in isn't its own undo step: undoing the drop removes the blocks, uploaded or not.
            // Undone or deleted while it waited its turn (asked of the document: the lesson on screen catches up later).
            if (!blockNow(ids[i]!)) {
              setUploads(({ [ids[i]!]: _, ...rest }) => rest);
              continue;
            }
            const { error, canceled } = await uploadInto(ids[i]!, items[i]!.f, items[i]!.kind, (fill) => doc.transact(fill, "cf-upload"));
            if (error) fail(new Error(`${items[i]!.f.name}: ${error}`));
            if (error || canceled) doc.transact(() => blockNow(ids[i]!) && deleteBlock(doc, ids[i]!), "cf-upload");
          }
        })();
      },
      insertTemplate: (templateId: string, index: number) => {
        fetch(`/api/templates/${encodeURIComponent(templateId)}`)
          .then(async (r) => {
            const d = await r.json();
            if (!r.ok) throw new Error(d.error ?? "Couldn't load the template.");
            // All the template's blocks land as one undo step.
            step(safe(() => {
              let first: string | null = null;
              doc.transact(() => (d.blocks as BlockInput[]).forEach((b, i) => {
                const id = addBlock(doc, L().id, b, index + i);
                first ??= id;
              }));
              select(first);
            }))();
          })
          .catch(fail);
      },
      saveTemplate: (blockId: string) => saveTemplate(L().blocks.filter((b) => b.id === blockId)),
      // A link that opens the course at this block (Rise's "Copy link to block"): paste it into a text link.
      copyLink: (blockId: string) => {
        const link = `#/lesson/${L().id}/${blockId}`;
        navigator.clipboard
          .writeText(link)
          .then(() => show(`Link copied (${link}). Select text in any block, add a link and paste it to jump here.`, 5000))
          .catch(() => fail(new Error(`Copy this link: ${link}`)));
      },
    };
  }, [doc, lessonKey, liveLesson, safe, step, fail, show, select, saveTemplate, uploadInto, cancelUpload, blockNow]);

  return { actions, uploads, starters };
}
