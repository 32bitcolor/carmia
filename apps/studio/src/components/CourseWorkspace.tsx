"use client";

import { BlockRenderer, CommentContext, EditingProvider, LabelsProvider, RuntimeProvider, type EditBridge } from "@carmia/blocks";
import { textDirection } from "@carmia/schema/labels";
import {
  Y, addBlock, addLesson, deleteBlock, deleteLesson, duplicateBlock, duplicateLesson, editBlockArray, moveBlock, moveLesson, setBlockDefaults, setBlockField, setCourseFields,
  tryReadCourse, updateLesson, setLessonField, editLessonArray, addBank, deleteBank, setBankField, editBankArray, setCourseField, editCourseArray,
  copyBlocks, deleteBlocks, duplicateBlocks, moveBlocks, styleBlocks,
} from "@carmia/collab";
import { courseBackgrounds, resolveTheme, themeToCss } from "@carmia/design";
import { MotionProvider } from "@carmia/motion";
import { BLOCK_CATALOG, starterBlock, withKind, type Block, type BlockInput, type BlockType, type Course } from "@carmia/schema";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { ArrowLeft, Palette, CircleHelp, Download, Eye, Presentation, ListChecks, SquareCheckBig, Lock, MessagesSquare, MoreHorizontal, Paintbrush, History, FileStack, PanelLeft, Redo2, Replace, Share2, Undo2, Users } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { share } from "@/lib/structural-share";
import { Inspector } from "./editor/Inspector";
import { LessonCanvas, type CanvasActions, type ManageState, type Upload } from "./editor/LessonCanvas";
import { ManageBlocksBar, type ManageBlockActions } from "./editor/ManageBlocksBar";
import { LessonOutline, outlineOf, type OutlineActions } from "./editor/LessonOutline";
import { PreviewOverlay } from "./editor/PreviewOverlay";
import { ThemePicker, type KitOption } from "./editor/ThemePicker";
import { DesignPanel } from "./editor/DesignPanel";
import { SwatchesContext } from "./editor/swatches";
import { CourseThemeMode } from "./theme/CourseThemeMode";
import { ImageReviewPanel } from "./editor/ImageReviewPanel";
import { imageReviewsAction, type ImageUpdateView } from "@/app/capture-actions";
import { BanksEditor, QuizEditor, type BankLibrary } from "./editor/QuizEditor";
import { getLibraryBankAction, listLibraryBanksAction, saveBankToLibraryAction } from "@/app/banks/actions";
import { GlossaryEditor } from "./editor/GlossaryEditor";
import { ScenarioMap } from "./editor/ScenarioMap";
import { CanvasEditor } from "./editor/CanvasEditor";
import { CheckPanel } from "./editor/CheckPanel";
import { RichRefsContext, type RichRefs } from "./editor/rich-refs";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences";
import { LmsExportDialog } from "./editor/LmsExportDialog";
import { ShareLinkDialog } from "./editor/ShareLinkDialog";
import { LtiLinkDialog } from "./editor/LtiLinkDialog";
import { TranslationsDialog } from "./editor/TranslationsDialog";
import { FindReplaceDialog } from "./editor/FindReplaceDialog";
import { SnapshotsDialog } from "./editor/SnapshotsDialog";
import { SourceContentDialog } from "./editor/SourceContentDialog";
import { ShareCourseDialog } from "./library/ShareCourseDialog";
import { CommentsPanel } from "./review/CommentsPanel";
import { ReviewDialog } from "./review/ReviewDialog";
import type { ThreadComment } from "./review/Thread";
import { RichField } from "./editor/RichField";
import type { FormOps } from "./editor/SchemaForm";
import { mediaKind, uploadMedia, type MediaKind } from "@/lib/upload";

type Status = "connecting" | "connected" | "disconnected";
interface Peer {
  clientId: number;
  name: string;
  color: string;
  blockId?: string;
}

const PEER_COLORS = ["#e5484d", "#f76b15", "#ffb224", "#30a46c", "#0090ff", "#8e4ec6", "#d6409f", "#12a594"];

/** One connection per course: Yjs doc + Hocuspocus provider + derived course JSON + undo. */
function useCourseDoc(courseId: string, collabUrl: string, user: { id: string; name: string }) {
  const [doc] = useState(() => new Y.Doc());
  const [course, setCourse] = useState<Course | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [synced, setSynced] = useState(false);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [undo, setUndo] = useState<Y.UndoManager | null>(null);
  const [stack, setStack] = useState({ undo: 0, redo: 0 });

  useEffect(() => {
    const p = new HocuspocusProvider({
      url: collabUrl,
      name: courseId,
      document: doc,
      token: async () => {
        const r = await fetch(`/api/courses/${courseId}/token`);
        if (!r.ok) throw new Error("token");
        return (await r.json()).token as string;
      },
      onStatus: ({ status }) => setStatus(status as Status),
      onSynced: ({ state }) => setSynced(state),
    });
    setProvider(p);
    const color = PEER_COLORS[[...user.id].reduce((n, c) => n + c.charCodeAt(0), 0) % PEER_COLORS.length]!;
    p.setAwarenessField("user", { name: user.name, color });
    const onAwareness = () => {
      const states = p.awareness?.getStates() ?? new Map();
      setPeers(
        [...states.entries()]
          .filter(([id, s]) => id !== doc.clientID && s.user)
          .map(([clientId, s]) => ({ clientId, name: s.user.name, color: s.user.color, blockId: s.blockId })),
      );
    };
    p.awareness?.on("change", onAwareness);
    const root = doc.getMap("course");
    // Unchanged lessons, blocks and theme stay the same objects (structural sharing), so a keystroke
    // re-renders only what it changed, not every lesson row and panel.
    const onChange = () => setCourse((prev) => {
      const next = tryReadCourse(doc);
      return next && prev ? share(prev, next) : next;
    });
    root.observeDeep(onChange);
    // Only local changes are tracked, so undo never reverts a co-editor's work.
    const um = new Y.UndoManager(root, { captureTimeout: 600 });
    const onStack = () => setStack({ undo: um.undoStack.length, redo: um.redoStack.length });
    um.on("stack-item-added", onStack);
    um.on("stack-item-popped", onStack);
    setUndo(um);
    return () => {
      root.unobserveDeep(onChange);
      p.awareness?.off("change", onAwareness);
      um.destroy();
      p.destroy();
    };
  }, [doc, courseId, collabUrl, user.id, user.name]);

  return { doc, course, status, synced, peers, provider, undo, stack };
}

const isTextTarget = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** True on windows 1024px and wider (Tailwind's lg): the editor's three-column layout. */
const WIDE = "(min-width: 1024px)";
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(WIDE).matches,
    () => true,
  );
}

/** The picture a new image block starts with (a dropped file replaces it, and its alt text). */
const STARTER_IMAGE_SRC = (starterBlock("image") as { content: { image: { src: string } } }).content.image.src;

/** "team-meeting_v2.mp4" → "Team meeting v2": a first title for a dropped video or audio file. */
const titleFromName = (name: string) => {
  const t = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : "";
};

/** The block a dropped file makes, before its upload finishes (the course's defaults for the type still apply). */
function droppedBlock(kind: MediaKind, name: string): BlockInput {
  const base = starterBlock(kind) as BlockInput & { content: Record<string, unknown> };
  if (kind === "image") return { ...base, content: { ...base.content, caption: "" } } as BlockInput;
  if (kind === "video") return { ...base, content: { ...base.content, source: "file", src: "", title: titleFromName(name), caption: "" } } as BlockInput;
  return { ...base, content: { ...base.content, src: "", title: titleFromName(name), caption: "" } } as BlockInput;
}

export function CourseWorkspace({ courseId, collabUrl, user, kits = [], prefs = DEFAULT_PREFERENCES, startWithComments = false, startWithShare = false, startAt, access = "edit" }: { courseId: string; startAt?: { lessonId: string; blockId?: string }; collabUrl: string; user: { id: string; name: string; role: string }; kits?: KitOption[]; prefs?: Preferences; startWithComments?: boolean; startWithShare?: boolean; access?: "view" | "edit" | "manage" }) {
  const { doc, course, status, synced, peers, provider, undo, stack } = useCourseDoc(courseId, collabUrl, user);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Manage blocks (Rise): null when off, else the ticked block ids.
  const [managed, setManaged] = useState<Set<string> | null>(null);
  const manageAnchor = useRef<string | null>(null);
  const [view, setView] = useState<"lesson" | "banks" | "glossary">("lesson");
  const [lms, setLms] = useState(false);
  const [shareLink, setShareLink] = useState(false);
  const [ltiLink, setLtiLink] = useState(false);
  const [translate, setTranslate] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [snapsOpen, setSnapsOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [scenarioMap, setScenarioMap] = useState(false);
  const [canvasEditor, setCanvasEditor] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(startWithShare && access !== "view");
  const [commentsOpen, setCommentsOpen] = useState(startWithComments);
  // Image updates from screenshot refresh runs, waiting for review (or recently reviewed).
  const [imageReview, setImageReview] = useState<{ canReview: boolean; updates: ImageUpdateView[] } | null>(null);
  const [imagesOpen, setImagesOpen] = useState(false);
  const loadImageReview = useCallback(() => {
    void imageReviewsAction(courseId).then((r) => r.ok && setImageReview(r.data!));
  }, [courseId]);
  useEffect(() => {
    loadImageReview();
    // From a notification: open the review straight away.
    if (new URLSearchParams(location.search).get("images") === "review") setImagesOpen(true);
  }, [loadImageReview]);
  const pendingImages = imageReview?.updates.filter((u) => u.status === "pending").length ?? 0;
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [commentTarget, setCommentTarget] = useState<string | null>(null);
  const loadComments = useCallback(async () => {
    const r = await fetch(`/api/courses/${courseId}/comments`).catch(() => null);
    if (r?.ok) setComments((await r.json()).comments);
  }, [courseId]);
  useEffect(() => {
    void loadComments();
    const t = setInterval(loadComments, 20_000);
    return () => clearInterval(t);
  }, [loadComments]);
  const openComments = comments.filter((c) => c.status !== "RESOLVED").length;
  const commentCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of comments) if (c.blockId && c.status !== "RESOLVED") m[c.blockId] = (m[c.blockId] ?? 0) + 1;
    return m;
  }, [comments]);
  const [inspector, setInspector] = useState(prefs.openSettingsOnSelect);
  const [designOpen, setDesignOpen] = useState(false);
  const [themeMode, setThemeMode] = useState(false);
  // Narrow windows (below 1024px): the lesson list is a drawer and side panels slide over the canvas.
  const wide = useWide();
  const [outlineOpen, setOutlineOpen] = useState(false);
  // With "open settings on select" off (or on a narrow window, where the panel would cover
  // the canvas), each new selection starts with the panel closed.
  useEffect(() => {
    if (!prefs.openSettingsOnSelect || !wide) setInspector(false);
  }, [selectedId, prefs.openSettingsOnSelect, wide]);
  useEffect(() => setOutlineOpen(false), [lessonId, view]);
  useEffect(() => {
    if (!outlineOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOutlineOpen(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [outlineOpen]);
  const [pickerAt, setPickerAt] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /** Files uploading into blocks (dropped onto the lesson or onto a media block), by block id. */
  const [uploads, setUploads] = useState<Record<string, Upload>>({});
  const [preview, setPreview] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const readOnly = user.role === "VIEWER";
  const lesson = course?.lessons.find((l) => l.id === lessonId) ?? course?.lessons[0];
  const selected = lesson?.blocks.find((b) => b.id === selectedId) ?? null;
  // The latest course and lesson for actions to read when they run. Actions built once (not per change)
  // stay the same objects while typing, so memoized lists and blocks don't re-render on every keystroke.
  const liveCourse = useRef(course);
  const liveLesson = useRef(lesson);
  liveCourse.current = course;
  liveLesson.current = lesson;
  const hasOutline = !!course && !!lesson;
  const lessonKey = lesson?.id;
  // The lesson list's summaries, shared with the previous render: unchanged while typing in a block.
  const outlinePrev = useRef<ReturnType<typeof outlineOf>[]>([]);
  const outlineLessons = (outlinePrev.current = share(outlinePrev.current, course ? course.lessons.map(outlineOf) : []));

  const backgrounds = course ? courseBackgrounds(course).sort().join(",") : "";
  const theme = useMemo(() => (course ? resolveTheme(course.theme, backgrounds ? backgrounds.split(",") : []) : null), [course?.theme, backgrounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const css = useMemo(() => (theme ? themeToCss(theme) : ""), [theme]);
  // Brand colors for every color picker: the course's swatches (a kit's palette), else its brand colors.
  const swatchKey = course ? [...(course.theme.swatches ?? []), course.theme.brand.primary, course.theme.brand.secondary, course.theme.brand.accent].join(",") : "";
  const swatches = useMemo(() => [...new Set(swatchKey.split(",").map((c) => c.trim().toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)))], [swatchKey]);

  const openSettings = useCallback(() => setInspector(true), []);
  const fail = useCallback((e: unknown) => {
    setToast(e instanceof Error ? e.message.replace(/^Invalid block update: /, "Can't do that: ") : String(e));
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);
  const safe = useCallback(<A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    try {
      fn(...a);
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  // Share which block I'm on, so co-editors see it.
  useEffect(() => {
    provider?.setAwarenessField("blockId", selectedId ?? undefined);
  }, [provider, selectedId]);

  const bridge: EditBridge = useMemo(
    () => ({ setField: (blockId, path, value) => safe(setBlockField)(doc, blockId, path, value), RichEditor: RichField }),
    [doc, safe],
  );

  // Discrete actions are always their own undo step; only continuous typing merges.
  const step = useCallback(<A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    undo?.stopCapturing();
    fn(...a);
    undo?.stopCapturing();
  }, [undo]);

  /**
   * Upload `file` into block `id` with progress on the block, then put it in with `apply` (as an undo step, or not).
   * Resolves false if it failed (said in a toast).
   */
  const uploadInto = useCallback(
    async (id: string, file: File, kind: MediaKind, apply: (fill: () => void) => void): Promise<boolean> => {
      const progress = (p: number) => setUploads((u) => ({ ...u, [id]: { name: file.name, progress: p } }));
      progress(0);
      try {
        const media = await uploadMedia(file, progress);
        apply(() => {
          const b = (doc.getMap("course").toJSON() as Course).lessons.flatMap((l) => l.blocks).find((x) => x.id === id);
          if (!b) return; // deleted while it uploaded
          if (kind === "image") {
            const current = b.type === "image" ? b.content.image : undefined;
            const fresh = !current?.src || current.src === STARTER_IMAGE_SRC;
            setBlockField(doc, id, ["content", "image"], { ...current, src: media.src, width: media.width, height: media.height, alt: fresh ? "" : (current?.alt ?? ""), decorative: current?.decorative ?? false, focal: { x: 0.5, y: 0.5 } });
          } else {
            if (kind === "video") setBlockField(doc, id, ["content", "source"], "file");
            setBlockField(doc, id, ["content", "src"], media.src);
          }
        });
        return true;
      } catch (e) {
        fail(new Error(`${file.name}: ${e instanceof Error ? e.message : "the upload failed."}`));
        return false;
      } finally {
        setUploads(({ [id]: _, ...rest }) => rest);
      }
    },
    [doc, fail],
  );

  const actions: CanvasActions | null = useMemo(() => {
    if (!lessonKey) return null;
    const L = () => liveLesson.current!;
    return {
      insert: step(safe((type: BlockType, index: number) => {
        // A starter block takes the course's defaults for its type (variant and style).
        const id = addBlock(doc, L().id, starterBlock(type), index, "replace");
        setSelectedId(id);
      })),
      move: step(safe((id: string, to: number) => moveBlock(doc, id, L().id, to))),
      duplicate: step(safe((id: string) => setSelectedId(duplicateBlock(doc, id)))),
      remove: step(safe((id: string) => {
        const i = L().blocks.findIndex((b) => b.id === id);
        deleteBlock(doc, id);
        setSelectedId(L().blocks[i + 1]?.id ?? L().blocks[i - 1]?.id ?? null);
      })),
      // A file dropped onto an image, video or audio block replaces its file (one undo step once it's in).
      dropMedia: (id: string, file: File) => {
        const m = mediaKind(file);
        const b = L().blocks.find((x) => x.id === id);
        if (!m || !b || b.type !== m.kind) return fail(new Error(`Drop ${b?.type === "image" ? "an image" : b?.type === "video" ? "an MP4 or WebM video" : "an audio file"} here to replace it.`));
        void uploadInto(id, file, m.kind, (fill) => step(safe(fill))());
      },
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
        setSelectedId(ids[0]!);
        if (items.length < files.length) fail(new Error(`${files.length - items.length} file${files.length - items.length === 1 ? " isn't" : "s aren't"} an image, video or audio file and ${files.length - items.length === 1 ? "was" : "were"} skipped.`));
        setUploads((u) => ({ ...u, ...Object.fromEntries(ids.map((id, i) => [id, { name: items[i]!.f.name, progress: 0 }])) }));
        // One at a time, in order (the server isn't flooded, and the first block is ready first).
        void (async () => {
          for (let i = 0; i < ids.length; i++) {
            // Filling in isn't its own undo step: undoing the drop removes the blocks, uploaded or not.
            const ok = await uploadInto(ids[i]!, items[i]!.f, items[i]!.kind, (fill) => doc.transact(fill, "cf-upload"));
            if (!ok) doc.transact(() => L().blocks.some((b) => b.id === ids[i]) && deleteBlock(doc, ids[i]!), "cf-upload");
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
              setSelectedId(first);
            }))();
          })
          .catch(fail);
      },
      saveTemplate: (blockId: string) => saveBlocksAsTemplate(L().blocks.filter((b) => b.id === blockId)),
      // A link that opens the course at this block (Rise's "Copy link to block"): paste it into a text link.
      copyLink: (blockId: string) => {
        const link = `#/lesson/${L().id}/${blockId}`;
        navigator.clipboard
          .writeText(link)
          .then(() => {
            setToast(`Link copied (${link}). Select text in any block, add a link and paste it to jump here.`);
            clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(() => setToast(null), 5000);
          })
          .catch(() => fail(new Error(`Copy this link: ${link}`)));
      },
    };
  }, [doc, lessonKey, safe, step, fail]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Save blocks as an organization-wide template (asks for a name). */
  function saveBlocksAsTemplate(blocks: Block[]) {
    const name = window.prompt("Template name", blocks.length === 1 ? BLOCK_CATALOG[blocks[0]!.type].label : lesson?.title ?? "");
    if (!name?.trim()) return;
    fetch("/api/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, blocks }) })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Couldn't save the template.");
        setToast(`Saved “${d.name}” to templates`);
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 3000);
      })
      .catch(fail);
  }

  const outline: OutlineActions | null = useMemo(() => {
    if (!hasOutline) return null;
    // The latest course and lesson, read when an action runs (not captured), so these actions stay the
    // same objects while typing and the lesson list doesn't re-render on every keystroke.
    const cur = () => ({ course: liveCourse.current!, lesson: liveLesson.current! });
    const pick = (id: string) => (setLessonId(id), setSelectedId(null), setView("lesson"));
    return {
      select: pick,
      add: step(safe(() => pick(addLesson(doc, { title: "Untitled lesson" }, (({ course, lesson }) => course.lessons.indexOf(lesson) + 1)(cur()))))),
      addQuiz: step(safe(() => pick(addLesson(doc, { title: "Quiz", type: "quiz" }, (({ course, lesson }) => course.lessons.indexOf(lesson) + 1)(cur()))))),
      addFromTemplate: (templateId: string) => {
        fetch(`/api/templates/${encodeURIComponent(templateId)}`)
          .then(async (r) => {
            const d = await r.json();
            if (!r.ok) throw new Error(d.error ?? "Couldn't load the template.");
            // The new lesson and all its blocks land as one undo step.
            step(safe(() => {
              let id = "";
              doc.transact(() => {
                id = addLesson(doc, { title: String(d.name || "Untitled lesson").slice(0, 200) }, (({ course, lesson }) => course.lessons.indexOf(lesson) + 1)(cur()));
                for (const b of d.blocks as BlockInput[]) addBlock(doc, id, b);
              });
              pick(id);
            }))();
          })
          .catch(fail);
      },
      addSection: step(safe(() => pick(addLesson(doc, { title: "Untitled lesson", section: "New section" }, (({ course, lesson }) => course.lessons.indexOf(lesson) + 1)(cur()))))),
      openBanks: () => (setView("banks"), setSelectedId(null)),
      openGlossary: () => (setView("glossary"), setSelectedId(null)),
      saveTemplate: (id: string) => {
        const l = cur().course.lessons.find((x) => x.id === id);
        if (l && l.blocks.length) saveBlocksAsTemplate(l.blocks);
        else fail(new Error("That lesson has no blocks to save."));
      },
      rename: step(safe((id: string, title: string) => updateLesson(doc, id, { title }))),
      setSection: step(safe((id: string, title: string | null) => updateLesson(doc, id, { section: title }))),
      duplicate: step(safe((id: string) => pick(duplicateLesson(doc, id)))),
      move: step(safe((id: string, to: number) => moveLesson(doc, id, to))),
      remove: step(safe((id: string) => {
        const { course, lesson } = cur();
        const i = course.lessons.findIndex((l) => l.id === id);
        deleteLesson(doc, id);
        if (id === lesson.id) pick(course.lessons[i + 1]?.id ?? course.lessons[i - 1]!.id);
      })),
    };
  }, [doc, hasOutline, safe, step, fail]); // eslint-disable-line react-hooks/exhaustive-deps

  const ops: FormOps | null = useMemo(
    () =>
      selected
        ? {
            // Layout/style picks are discrete steps; typing in content fields merges.
            set: (path, value) => {
              // Switching question kind fills the new kind's fields in the same step.
              if (selected.type === "knowledge-check" && path.length === 2 && path[0] === "content" && path[1] === "kind")
                return step(safe(setBlockField))(doc, selected.id, ["content"], withKind(selected.content, value as never));
              (path[0] === "content" && typeof value === "string" ? safe(setBlockField) : step(safe(setBlockField)))(doc, selected.id, path, value);
            },
            array: (path, op) => step(safe(editBlockArray))(doc, selected.id, path, op),
          }
        : null,
    [doc, selected, safe, step],
  );

  // Quiz settings/questions and question banks: typing merges, everything else is a discrete step.
  const lessonOps: FormOps | null = useMemo(
    () =>
      lesson
        ? {
            set: (path, value) => (typeof value === "string" ? safe(setLessonField) : step(safe(setLessonField)))(doc, lesson.id, path, value),
            array: (path, op) => step(safe(editLessonArray))(doc, lesson.id, path, op),
          }
        : null,
    [doc, lesson, safe, step],
  );
  // Glossary and footnotes (course-level lists).
  const courseOps: FormOps = useMemo(
    () => ({
      set: (path, value) => (typeof value === "string" ? safe(setCourseField) : step(safe(setCourseField)))(doc, path, value),
      array: (path, op) => step(safe(editCourseArray))(doc, path, op),
    }),
    [doc, safe, step],
  );
  const glossary = course?.glossary;
  const richRefs: RichRefs | null = useMemo(
    () =>
      glossary && !readOnly
        ? {
            glossary: glossary.map((g) => ({ id: g.id, term: g.term })),
            lessons: outlineLessons.map((l) => ({ id: l.id, title: l.title })),
            addTerm: (term, definition) => {
              const id = Math.random().toString(36).slice(2, 10);
              let ok = false;
              step(safe(() => (editCourseArray(doc, ["glossary"], { insert: { id, term, definition } }), (ok = true))))();
              return ok ? id : undefined;
            },
            addFootnote: (text) => {
              const id = Math.random().toString(36).slice(2, 10);
              let ok = false;
              step(safe(() => (editCourseArray(doc, ["footnotes"], { insert: { id, text } }), (ok = true))))();
              return ok ? id : undefined;
            },
          }
        : null,
    // Not `course`: this is context for every rich-text field, and it must not change on every keystroke.
    [glossary, outlineLessons, doc, safe, step, readOnly],
  );
  const bankOps = useCallback(
    (bankId: string): FormOps => ({
      set: (path, value) => (typeof value === "string" ? safe(setBankField) : step(safe(setBankField)))(doc, bankId, path, value),
      array: (path, op) => step(safe(editBankArray))(doc, bankId, path, op),
    }),
    [doc, safe, step],
  );

  // The organization's question library (loaded when the banks page opens).
  const [libraryBanks, setLibraryBanks] = useState<BankLibrary["banks"]>(null);
  useEffect(() => {
    if (view !== "banks") return;
    let live = true;
    listLibraryBanksAction().then((r) => live && r.ok && setLibraryBanks(r.banks));
    return () => {
      live = false;
    };
  }, [view]);
  const notify = useCallback((text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // Manage blocks: leave the mode when the lesson changes; drop ids that no longer exist.
  useEffect(() => setManaged(null), [lesson?.id]);
  const manageState: ManageState | undefined = useMemo(() => {
    if (!managed || !lesson) return undefined;
    return {
      selected: managed,
      toggle: (id, range) => {
        const ids = lesson.blocks.map((b) => b.id);
        const next = new Set(managed);
        if (range && manageAnchor.current && ids.includes(manageAnchor.current)) {
          const [a, b] = [ids.indexOf(manageAnchor.current), ids.indexOf(id)].sort((x, y) => x - y);
          for (const x of ids.slice(a!, b! + 1)) next.add(x);
        } else if (next.has(id)) next.delete(id);
        else next.add(id);
        manageAnchor.current = id;
        setManaged(next);
      },
    };
  }, [managed, lesson]);
  const manageActions: ManageBlockActions | null = useMemo(() => {
    if (!managed || !lesson) return null;
    const ids = [...managed];
    const n = `${ids.length} block${ids.length === 1 ? "" : "s"}`;
    const title = (id: string) => course?.lessons.find((l) => l.id === id)?.title || "the lesson";
    return {
      duplicate: step(safe(() => {
        setManaged(new Set(duplicateBlocks(doc, ids)));
        notify(`Duplicated ${n}. The copies are selected.`);
      })),
      remove: step(safe(() => {
        deleteBlocks(doc, ids);
        setManaged(new Set());
        notify(`Deleted ${n}. Ctrl+Z brings them back.`);
      })),
      moveTo: step(safe((to: string) => {
        moveBlocks(doc, ids, to);
        setManaged(new Set());
        notify(`Moved ${n} to the end of “${title(to)}”.`);
      })),
      copyTo: step(safe((to: string) => {
        copyBlocks(doc, ids, to);
        notify(`Copied ${n} to the end of “${title(to)}”.`);
      })),
      style: step(safe((style: Record<string, unknown>) => {
        styleBlocks(doc, ids, style);
        notify(`Styled ${n}.`);
      })),
      saveTemplate: () => saveBlocksAsTemplate(lesson.blocks.filter((b) => managed.has(b.id))),
    };
  }, [managed, lesson, course, doc, step, safe, notify]); // eslint-disable-line react-hooks/exhaustive-deps
  const library: BankLibrary = useMemo(
    () => ({
      banks: libraryBanks,
      add: async (libraryId) => {
        const r = await getLibraryBankAction(libraryId);
        if (!r.ok) return fail(new Error(r.error));
        step(safe(() => void addBank(doc, { title: r.title, questions: r.questions, libraryId, libraryVersion: r.version })))();
      },
      update: async (bankId, libraryId) => {
        const r = await getLibraryBankAction(libraryId);
        if (!r.ok) return fail(new Error(r.error));
        step(
          safe(() => {
            setBankField(doc, bankId, ["title"], r.title);
            setBankField(doc, bankId, ["questions"], r.questions);
            setBankField(doc, bankId, ["libraryVersion"], r.version);
          }),
        )();
        notify(`Updated to version ${r.version}.`);
      },
      save: async (bankId) => {
        const b = course?.banks.find((x) => x.id === bankId);
        if (!b) return;
        const r = await saveBankToLibraryAction({ title: b.title, questions: b.questions });
        if (!r.ok) return fail(new Error(r.error));
        step(
          safe(() => {
            setBankField(doc, bankId, ["libraryId"], r.id);
            setBankField(doc, bankId, ["libraryVersion"], r.version);
          }),
        )();
        setLibraryBanks(null);
        listLibraryBanksAction().then((x) => x.ok && setLibraryBanks(x.banks));
        notify("Saved to the library. This bank is now linked to it.");
      },
      unlink: step(
        safe((bankId: string) => {
          setBankField(doc, bankId, ["libraryId"], undefined);
          setBankField(doc, bankId, ["libraryVersion"], undefined);
        }),
      ),
    }),
    [libraryBanks, course, doc, safe, step, fail, notify],
  );

  // Keyboard: undo/redo everywhere; block shortcuts when not typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) undo?.redo();
        else undo?.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") return (e.preventDefault(), void undo?.redo());
      // Ctrl/Cmd+H (Ctrl/Cmd+Shift+F too): course-wide find and replace.
      if (mod && (e.key.toLowerCase() === "h" || (e.shiftKey && e.key.toLowerCase() === "f"))) return (e.preventDefault(), setFindOpen(true));
      if (preview || scenarioMap || canvasEditor || readOnly || isTextTarget(e.target) || !actions || !lesson) return;
      if (managed) {
        if (e.key === "Escape") (e.preventDefault(), setManaged(null));
        else if (mod && e.key.toLowerCase() === "a") (e.preventDefault(), setManaged(new Set(lesson.blocks.map((b) => b.id))));
        else if ((e.key === "Delete" || e.key === "Backspace") && managed.size) (e.preventDefault(), manageActions?.remove());
        else if (mod && e.key.toLowerCase() === "d" && managed.size) (e.preventDefault(), manageActions?.duplicate());
        return;
      }
      const i = lesson.blocks.findIndex((b) => b.id === selectedId);
      if (e.key === "/") {
        e.preventDefault();
        setPickerAt(i >= 0 ? i + 1 : lesson.blocks.length);
      } else if (i < 0) return;
      else if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), actions.remove(selectedId!));
      else if (mod && e.key.toLowerCase() === "d") (e.preventDefault(), actions.duplicate(selectedId!));
      else if (e.altKey && e.key === "ArrowUp" && i > 0) (e.preventDefault(), actions.move(selectedId!, i - 1));
      else if (e.altKey && e.key === "ArrowDown" && i < lesson.blocks.length - 1) (e.preventDefault(), actions.move(selectedId!, i + 1));
      else if (e.key === "ArrowUp" && i > 0) (e.preventDefault(), setSelectedId(lesson.blocks[i - 1]!.id));
      else if (e.key === "ArrowDown" && i < lesson.blocks.length - 1) (e.preventDefault(), setSelectedId(lesson.blocks[i + 1]!.id));
      else if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, actions, lesson, selectedId, readOnly, preview, scenarioMap, canvasEditor, managed, manageActions]);

  // Opened from a link to one block (?lesson=…&block=…, e.g. from Question results): go there once.
  const startedAt = useRef(false);
  useEffect(() => {
    if (startedAt.current || !course || !startAt) return;
    startedAt.current = true;
    if (!course.lessons.some((l) => l.id === startAt.lessonId)) return;
    setLessonId(startAt.lessonId);
    setView("lesson");
    if (startAt.blockId) {
      setSelectedId(startAt.blockId);
      setTimeout(() => document.querySelector(`[data-block-id="${startAt.blockId}"]`)?.scrollIntoView({ block: "center" }), 300);
    }
  }, [course, startAt]);

  // Keep the selected block in view when it changes via keyboard.
  useEffect(() => {
    if (selectedId) document.querySelector(`[data-block-id="${selectedId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  if (!synced || !course || !lesson || !theme || !actions || !outline) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm text-ink-3" role="status">
        {status === "disconnected" ? "Can't reach the collaboration server. Retrying…" : "Opening course…"}
      </div>
    );
  }

  const lessonIndex = course.lessons.indexOf(lesson);
  // Training Decks: the number of this lesson's first slide (title slide, then one per block or joined group).
  const slidesIn = (l: (typeof course.lessons)[number]) => {
    if (l.type === "quiz") return 1;
    const shown = l.blocks.filter((b) => b.type !== "continue");
    return Math.max(1, shown.filter((b, i) => i === shown.length - 1 || !b.style?.joinNext).length);
  };
  const deckFirstSlide = course.format === "deck" && lesson.type !== "quiz" ? (course.cover.enabled !== false ? 1 : 0) + course.lessons.slice(0, lessonIndex).reduce((n, l) => n + slidesIn(l), 0) + 1 : undefined;
  const peerOn = new Map(peers.filter((p) => p.blockId).map((p) => [p.blockId!, p]));
  const showImages = imagesOpen && !!imageReview && !commentsOpen && !checkOpen;
  const showDesign = !showImages && designOpen && !commentsOpen && !checkOpen && !readOnly;
  const showInspector = !showImages && !showDesign && !commentsOpen && !checkOpen && inspector && !!selected && !!ops && !readOnly;
  const sidePanel = showInspector || commentsOpen || checkOpen || showDesign || showImages;

  return (
    <MotionConfig reducedMotion={prefs.reduceMotion === "always" ? "always" : "user"}>
    <SwatchesContext.Provider value={swatches}>
    <RichRefsContext.Provider value={richRefs}>
    <div className="grid h-dvh grid-rows-[56px_1fr]">
      {/* ------------------------------------------------------------ top bar */}
      <header className="flex min-w-0 items-center gap-2 border-b border-line bg-white px-3 max-sm:gap-1 max-sm:px-1.5 xl:gap-3">
        <Link href="/" className="btn-ghost shrink-0 px-2" aria-label="All courses">
          <ArrowLeft size={17} />
        </Link>
        {!wide && (
          <button className="btn-ghost h-8 shrink-0 px-2" aria-expanded={outlineOpen} aria-label={course.format === "microlearning" ? "Page and question banks" : "Lessons"} title="Lessons" onClick={() => setOutlineOpen((o) => !o)}>
            <PanelLeft size={17} />
          </button>
        )}
        <input
          aria-label="Course title"
          className="min-w-[4.5rem] flex-1 truncate rounded-md bg-transparent px-2 py-1 text-[15px] font-semibold tracking-tight outline-none hover:bg-black/[0.04] focus:bg-black/[0.04]"
          value={course.title}
          readOnly={readOnly}
          onChange={(e) => safe(setCourseFields)(doc, { title: e.target.value })}
        />
        {!readOnly && (
          <div className="flex shrink-0 items-center">
            <button className="btn-ghost h-8 px-2 max-sm:hidden" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!stack.undo} onClick={() => undo?.undo()}>
              <Undo2 size={16} />
            </button>
            <button className="btn-ghost h-8 px-2 max-sm:hidden" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!stack.redo} onClick={() => undo?.redo()}>
              <Redo2 size={16} />
            </button>
          </div>
        )}
        <div role="group" className="flex shrink-0 items-center -space-x-1.5 max-sm:hidden" aria-label={`${peers.length} other editor${peers.length === 1 ? "" : "s"}`}>
          {peers.map((p) => (
            <span key={p.clientId} title={p.name} className="grid size-7 place-items-center rounded-full border-2 border-white text-[11px] font-bold text-white" style={{ background: p.color }}>
              {p.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-3" role="status" title={status === "connected" ? "Saved" : status === "connecting" ? "Connecting" : "Offline"}>
          <span className={`size-2 rounded-full ${status === "connected" ? "bg-emerald-500" : status === "connecting" ? "bg-amber-400" : "bg-red-500"}`} />
          {/* Narrow windows keep the dot; the word stays for screen readers. */}
          <span className="max-lg:sr-only">{status === "connected" ? "Saved" : status === "connecting" ? "Connecting" : "Offline"}</span>
        </span>
        {!readOnly && (
          <button className="btn-ghost h-8 shrink-0 max-sm:hidden max-2xl:px-2" aria-label="Theme" title="Theme: themes and brand kits, colors, fonts, cover and menu, with a live preview" onClick={() => setThemeMode(true)}>
            <Palette size={16} /> <span className="max-2xl:hidden">Theme</span>
          </button>
        )}
        <div className="shrink-0 max-sm:hidden">
          <ThemePicker doc={doc} theme={course.theme} kits={kits} readOnly={readOnly} onError={fail} />
        </div>
        {!readOnly && (
          <button className="btn-ghost h-8 shrink-0 max-md:hidden max-2xl:px-2" aria-pressed={designOpen} aria-label="Design" title="Design: cover page, navigation, lesson headers" onClick={() => (setDesignOpen((o) => !o), setCheckOpen(false), setCommentsOpen(false))}>
            <Paintbrush size={16} /> <span className="max-2xl:hidden">Design</span>
          </button>
        )}
        {course.format === "deck" && (
          // Present: the deck in its own tab, ready for full screen and the presenter view.
          <a className="btn-ghost h-8 shrink-0 max-md:hidden max-xl:px-2" href={`/demo/index.html?src=/api/courses/${courseId}/export&present=${courseId}#/slide/1`} target="_blank" rel="noopener" title="Present the deck in a new tab (full screen and presenter view are in its toolbar)">
            <Presentation size={15} /> <span className="max-xl:hidden">Present</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
        <button className="btn-primary h-8 shrink-0 max-xl:px-2.5" onClick={() => setPreview(true)} aria-label="Preview" title="Preview">
          <Eye size={15} /> <span className="max-xl:hidden">Preview</span>
        </button>
        {/* Main actions, labeled from 1280px (icons below). Occasional tools live in More; below 768px everything does. */}
        <div className="flex shrink-0 items-center max-md:hidden">
          <button className="btn-ghost max-xl:px-2" aria-pressed={checkOpen} aria-label="Check" title="Check: accessibility and quality issues" onClick={() => (setCheckOpen((o) => !o), setCommentsOpen(false))}>
            <ListChecks size={15} /> <span className="max-xl:hidden">Check</span>
          </button>
          <button className="btn-ghost relative max-xl:px-2" aria-pressed={commentsOpen} title="Comments" onClick={() => (setCommentsOpen((o) => !o), setCheckOpen(false))}>
            {/* The name comes from the visible text (WCAG 2.5.3): "Comments 2 open". */}
            <MessagesSquare size={15} aria-hidden /> <span className="max-xl:sr-only">Comments</span>
            {openComments > 0 && (
              <span className="rounded-full bg-amber-300 px-1.5 text-[11px] font-bold text-amber-950">
                {openComments}
                <span className="sr-only"> open</span>
              </span>
            )}
          </button>
          <button className="btn-ghost max-[1400px]:px-2" onClick={() => setPeopleOpen(true)} aria-label="Collaborate" title="Collaborate: people who can open and edit this course">
            <Users size={15} /> <span className="max-[1400px]:hidden">Collaborate</span>
          </button>
          {!readOnly && (
            <button className="btn-ghost max-xl:px-2" onClick={() => setReviewOpen(true)} aria-label="Share" title="Share for review">
              <Share2 size={15} /> <span className="max-xl:hidden">Share</span>
            </button>
          )}
        </div>
        <MoreMenu
          className="md:hidden"
          items={[
            ...(!readOnly
              ? [
                  { label: "Undo", icon: <Undo2 size={15} />, onSelect: () => undo?.undo(), disabled: !stack.undo, className: "sm:hidden" },
                  { label: "Redo", icon: <Redo2 size={15} />, onSelect: () => undo?.redo(), disabled: !stack.redo, className: "sm:hidden" },
                ]
              : []),
            ...(!readOnly ? [{ label: "Theme", icon: <Palette size={15} />, onSelect: () => setThemeMode(true) }] : []),
            ...(!readOnly ? [{ label: "Theme and design", icon: <Paintbrush size={15} />, onSelect: () => (setDesignOpen((o) => !o), setCheckOpen(false), setCommentsOpen(false)) }] : []),
            { label: checkOpen ? "Hide check" : "Check", icon: <ListChecks size={15} />, onSelect: () => (setCheckOpen((o) => !o), setCommentsOpen(false)) },
            { label: openComments > 0 ? `Comments (${openComments} open)` : "Comments", icon: <MessagesSquare size={15} />, onSelect: () => (setCommentsOpen((o) => !o), setCheckOpen(false)) },
            { label: "Find and replace", icon: <Replace size={15} />, onSelect: () => setFindOpen(true) },
            { label: "Snapshots", icon: <History size={15} />, onSelect: () => setSnapsOpen(true) },
            { label: "Source content", icon: <FileStack size={15} />, onSelect: () => setSourcesOpen(true) },
            { label: "Collaborate", icon: <Users size={15} />, onSelect: () => setPeopleOpen(true) },
            ...(!readOnly ? [{ label: "Share for review", icon: <Share2 size={15} />, onSelect: () => setReviewOpen(true) }] : []),
            { label: "Help", icon: <CircleHelp size={15} />, href: "/help" },
          ]}
        />
        <ExportMenu courseId={courseId} onLms={() => setLms(true)} onShareLink={() => setShareLink(true)} onLti={() => setLtiLink(true)} onTranslate={() => setTranslate(true)} />
        <MoreMenu
          className="max-md:hidden"
          items={[
            { label: "Find and replace", icon: <Replace size={15} />, onSelect: () => setFindOpen(true) },
            { label: "Snapshots", icon: <History size={15} />, onSelect: () => setSnapsOpen(true) },
            { label: "Source content", icon: <FileStack size={15} />, onSelect: () => setSourcesOpen(true) },
            { label: "Help", icon: <CircleHelp size={15} />, href: "/help" },
          ]}
        />
        {readOnly && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-ink-3" title="View only">
            <Lock size={12} /> <span className="max-lg:sr-only">View only</span>
          </span>
        )}
      </header>

      <div className={`grid min-h-0 grid-cols-1 [&>*]:min-w-0 ${sidePanel ? (commentsOpen || checkOpen ? "lg:grid-cols-[248px_1fr_360px]" : "lg:grid-cols-[248px_1fr_330px]") : "lg:grid-cols-[248px_1fr]"}`}>
        {/* Narrow windows: a backdrop behind the lesson drawer or a side panel; selecting it closes them. */}
        {!wide && (outlineOpen || sidePanel) && (
          <div
            className="fixed inset-x-0 bottom-0 top-14 z-30 bg-black/30"
            aria-hidden
            onClick={() => (setOutlineOpen(false), setInspector(false), setDesignOpen(false), setCommentsOpen(false), setCheckOpen(false), setImagesOpen(false))}
          />
        )}
        {/* ------------------------------------------------------------ outline */}
        <div className={wide ? "grid min-h-0" : outlineOpen ? "fixed bottom-0 left-0 top-14 z-40 grid w-[min(300px,85vw)] shadow-2xl" : "hidden"}>
        <LessonOutline micro={course.format === "microlearning"} lessons={outlineLessons} activeId={view === "lesson" ? lesson.id : ""} actions={outline!} readOnly={readOnly} bankCount={course.banks.length} banksActive={view === "banks"} glossaryCount={course.glossary.length + course.footnotes.length} glossaryActive={view === "glossary"} />
        </div>

        {/* ------------------------------------------------------------- canvas */}
        <main
          className="min-h-0 overflow-y-auto bg-canvas px-6 py-6 max-md:px-3 max-md:py-4 max-sm:px-1.5"
          aria-label="Lesson canvas"
          onPointerDown={(e) => e.target === e.currentTarget && setSelectedId(null)}
        >
          <style>{css}</style>
          {pendingImages > 0 && !showImages && (
            <div role="status" className="mx-auto mb-4 flex max-w-[1100px] flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13.5px] text-amber-950">
              <span className="flex-1">
                <strong>
                  {pendingImages} image update{pendingImages === 1 ? "" : "s"}
                </strong>{" "}
                from a screenshot refresh {pendingImages === 1 ? "is" : "are"} waiting for review. The course can&apos;t be published until {imageReview?.canReview ? "you sign off" : "its owner signs off"}.
              </span>
              <button type="button" className="btn-ghost h-8 border border-amber-300 bg-white px-3 text-[13px]" onClick={() => (setImagesOpen(true), setDesignOpen(false), setCommentsOpen(false), setCheckOpen(false))}>
                Review images
              </button>
            </div>
          )}
          {view === "glossary" ? (
            <GlossaryEditor course={course} ops={courseOps} readOnly={readOnly} />
          ) : view === "banks" ? (
            <BanksEditor
              banks={course.banks}
              readOnly={readOnly}
              onAdd={step(safe(() => void addBank(doc, { title: `Question bank ${course.banks.length + 1}` })))}
              onDelete={step(safe((id: string) => deleteBank(doc, id)))}
              bankOps={bankOps}
              library={library}
            />
          ) : (
          <>
          <style>{[...peerOn].map(([id, p]) => `[data-block-id="${id}"]{--ed-peer:${p.color}}[data-block-id="${id}"]::after{content:"${p.name.replace(/["\\]/g, "")}";display:block}`).join("")}</style>
          {!readOnly && lesson.type !== "quiz" && lesson.blocks.length > 0 && (managed && manageActions ? (
            <ManageBlocksBar
              count={managed.size}
              total={lesson.blocks.length}
              lessons={course.lessons.filter((l) => l.id !== lesson.id && l.type !== "quiz").map((l) => ({ id: l.id, title: l.title }))}
              onSelectAll={() => setManaged(new Set(lesson.blocks.map((b) => b.id)))}
              onSelectNone={() => setManaged(new Set())}
              onDone={() => setManaged(null)}
              actions={manageActions}
            />
          ) : (
            <div className="mx-auto mb-2 flex max-w-[1180px] justify-end">
              <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-black/[0.05]" onClick={() => (setManaged(new Set()), setSelectedId(null), setInspector(false))}>
                <SquareCheckBig size={14} /> Manage blocks
              </button>
            </div>
          ))}
          <div className="cf-theme ed-canvas mx-auto max-w-[1180px] rounded-xl shadow-[0_1px_3px_rgb(0_0_0/0.06),0_20px_50px_-20px_rgb(0_0_0/0.18)]" data-mode={theme.mode} data-surface="page" data-readonly={readOnly || undefined} lang={course.locale} dir={textDirection(course.locale)}>
            <LabelsProvider labels={course.labels} locale={course.locale}>
            <MotionProvider tokens={theme.motion}>
              <CommentContext.Provider value={commentsOpen ? { counts: commentCounts, active: commentTarget ?? undefined, onComment: (id) => (setCommentTarget(id), setSelectedId(id)) } : null}>
              <RuntimeProvider courseId={course.id} banks={course.banks} glossary={course.glossary} footnotes={course.footnotes}>
                <header className="cf-lesson-header" data-surface="page" style={{ paddingBottom: 12 }}>
                  <div className="cf-lesson-header__inner">
                    {course.format === "microlearning" ? (
                      <>
                        {/* One page: its header is the course's title (and the cover's eyebrow, if any). */}
                        <p className="cf-lesson-header__eyebrow">{course.cover.eyebrow || "Microlearning"}</p>
                        <input
                          aria-label="Page title"
                          className="cf-lesson-header__title w-full bg-transparent outline-none"
                          value={course.title}
                          readOnly={readOnly}
                          onChange={(e) => safe(setCourseFields)(doc, { title: e.target.value })}
                        />
                      </>
                    ) : (
                      <>
                        <p className="cf-lesson-header__eyebrow">
                          {(() => {
                            // Rise's "Include in lesson count": a quiz can stay out of the numbering.
                            const counted = course.lessons.filter((l) => !(l.type === "quiz" && l.quiz?.countInLessons === false));
                            const n = counted.findIndex((l) => l.id === lesson.id);
                            return `${lesson.type === "quiz" ? "Quiz" : ""}${lesson.type === "quiz" && n >= 0 ? " · " : ""}${n >= 0 ? `Lesson ${n + 1} of ${counted.length}` : ""}`;
                          })()}
                        </p>
                        <input
                          aria-label="Lesson title"
                          className="cf-lesson-header__title w-full bg-transparent outline-none"
                          value={lesson.title}
                          readOnly={readOnly}
                          onChange={(e) => safe(updateLesson)(doc, lesson.id, { title: e.target.value })}
                        />
                        {course.authors.length > 0 && !readOnly && (
                          // Rise's per-lesson author: this lesson's header names one person instead of everyone.
                          <label className="mt-2 inline-flex items-center gap-2 font-sans text-[12.5px] text-ink-3">
                            Lesson author
                            <select
                              className="h-7 rounded-md border border-line bg-white px-1.5 text-[12.5px] text-ink"
                              value={lesson.authorId ?? ""}
                              onChange={(e) => safe(updateLesson)(doc, lesson.id, { authorId: e.target.value || null })}
                            >
                              <option value="">All course authors</option>
                              {course.author && <option value="main">{course.author.name}</option>}
                              {course.authors.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </>
                    )}
                  </div>
                </header>
                {readOnly ? (
                  <LessonCanvasReadOnly blocks={lesson.blocks} />
                ) : (
                  <EditingProvider bridge={bridge}>
                    <LessonCanvas
                      key={lesson.id}
                      blocks={lesson.blocks}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                      actions={actions}
                      onOpenSettings={openSettings}
                      pickerAt={pickerAt}
                      setPickerAt={setPickerAt}
                      manage={manageState}
                      firstSlide={deckFirstSlide}
                      uploads={uploads}
                    />
                  </EditingProvider>
                )}
              </RuntimeProvider>
              </CommentContext.Provider>
            </MotionProvider>
            </LabelsProvider>
          </div>
          {lesson.type === "quiz" && lessonOps && <QuizEditor lesson={lesson} lessons={course.lessons.filter((l) => l.id !== lesson.id).map((l) => ({ id: l.id, title: l.title }))} banks={course.banks} ops={lessonOps} readOnly={readOnly} onPreview={() => setPreview(true)} onOpenBanks={() => setView("banks")} />}
          {prefs.shortcutHints && <p className="mx-auto mt-4 max-w-[1180px] text-center text-xs text-ink-3">
            <kbd>/</kbd> insert · <kbd>↑</kbd>
            <kbd>↓</kbd> select · <kbd>Alt</kbd>+<kbd>↑</kbd>
            <kbd>↓</kbd> move · <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate · <kbd>Del</kbd> delete · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo
          </p>}
          </>
          )}
        </main>

        {/* Side panels: a column on wide windows, a sheet over the canvas on narrow ones. */}
        {sidePanel && (
          <div className={wide ? "grid min-h-0 grid-cols-1" : "fixed bottom-0 right-0 top-14 z-40 grid w-[min(380px,100vw)] grid-cols-1 shadow-2xl"}>
        {showImages && <ImageReviewPanel courseId={courseId} updates={imageReview!.updates} canReview={imageReview!.canReview} onChanged={loadImageReview} onClose={() => setImagesOpen(false)} />}
        {checkOpen && !commentsOpen && (
          <CheckPanel
            course={course}
            onClose={() => setCheckOpen(false)}
            onGo={(lid, bid) => {
              if (lid && course.lessons.some((l) => l.id === lid)) setLessonId(lid);
              setView("lesson");
              setSelectedId(bid ?? null);
              if (bid) setTimeout(() => document.querySelector(`[data-block-id="${bid}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
            }}
          />
        )}
        {commentsOpen && (
          <CommentsPanel
            courseId={courseId}
            course={course}
            comments={comments}
            reload={loadComments}
            target={commentTarget}
            onTarget={setCommentTarget}
            readOnly={readOnly}
            onClose={() => (setCommentsOpen(false), setCommentTarget(null))}
            onShow={(c) => {
              if (c.lessonId && course.lessons.some((l) => l.id === c.lessonId)) setLessonId(c.lessonId);
              setView("lesson");
              if (c.blockId) setSelectedId(c.blockId);
            }}
          />
        )}
        {showDesign && <DesignPanel onThemeMode={() => setThemeMode(true)} course={course} theme={theme} set={(patch) => step(safe(setCourseFields))(doc, patch)} setBlockDefaults={(d, applyTo) => step(safe(setBlockDefaults))(doc, d, applyTo)} onClose={() => setDesignOpen(false)} onPreview={() => setPreview(true)} themePicker={<ThemePicker doc={doc} theme={course.theme} kits={kits} readOnly={readOnly} onError={fail} />} />}
        {showInspector && <Inspector key={selected.id} courseId={courseId} stepped={course.navigation.blocks === "step" || course.format === "deck"} deck={course.format === "deck"} block={selected} theme={theme} ops={ops} onClose={() => setInspector(false)} lessons={course.lessons.map((l) => ({ id: l.id, title: l.title }))} banks={course.banks.map((b) => ({ id: b.id, title: b.title }))} onOpenScenario={() => setScenarioMap(true)} onOpenCanvas={() => setCanvasEditor(true)} />}
          </div>
        )}
      </div>
      {scenarioMap && selected?.type === "scenario" && ops && <ScenarioMap block={selected} ops={ops} readOnly={readOnly} onClose={() => setScenarioMap(false)} />}
      {canvasEditor && selected?.type === "canvas" && ops && theme && <CanvasEditor block={selected} ops={ops} readOnly={readOnly} theme={theme} lessons={course.lessons.map((l) => ({ id: l.id, title: l.title }))} onClose={() => setCanvasEditor(false)} />}

      <AnimatePresence>{peopleOpen && <ShareCourseDialog courseId={courseId} onClose={() => setPeopleOpen(false)} />}</AnimatePresence>
      <AnimatePresence>{reviewOpen && <ReviewDialog courseId={courseId} courseTitle={course.title} onClose={() => (setReviewOpen(false), void loadComments())} />}</AnimatePresence>
      <AnimatePresence>{snapsOpen && <SnapshotsDialog courseId={courseId} readOnly={readOnly} onClose={() => setSnapsOpen(false)} />}</AnimatePresence>
      <AnimatePresence>{sourcesOpen && <SourceContentDialog courseId={courseId} readOnly={readOnly} onClose={() => setSourcesOpen(false)} />}</AnimatePresence>
      <AnimatePresence>
        {findOpen && (
          <FindReplaceDialog
            doc={doc}
            course={course}
            readOnly={readOnly}
            onClose={() => setFindOpen(false)}
            onShow={(h) => {
              if (h.lessonId) setLessonId(h.lessonId);
              setView("lesson");
              setSelectedId(h.blockId);
              setFindOpen(false);
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{translate && <TranslationsDialog course={course} readOnly={readOnly} onClose={() => setTranslate(false)} />}</AnimatePresence>
      <AnimatePresence>{shareLink && <ShareLinkDialog courseId={courseId} readOnly={readOnly} onClose={() => setShareLink(false)} />}</AnimatePresence>
      <AnimatePresence>{ltiLink && <LtiLinkDialog courseId={courseId} readOnly={readOnly} isOwner={user.role === "OWNER"} onClose={() => setLtiLink(false)} />}</AnimatePresence>
      <AnimatePresence>{lms && <LmsExportDialog course={course} readOnly={readOnly} onTracking={step(safe((patch: Partial<Course["tracking"]>) => setCourseFields(doc, { tracking: patch })))} onClose={() => setLms(false)} />}</AnimatePresence>
      <AnimatePresence>
        {themeMode && !readOnly && (
          <CourseThemeMode
            doc={doc}
            course={course}
            theme={theme}
            kits={kits}
            undo={undo}
            lessonId={lesson.id}
            set={(patch) => step(safe(setCourseFields))(doc, patch)}
            setBlockDefaults={(d, applyTo) => step(safe(setBlockDefaults))(doc, d, applyTo)}
            onClose={() => setThemeMode(false)}
            onError={fail}
            canManageKits={user.role !== "VIEWER"}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{preview && <PreviewOverlay course={course} lessonId={lesson.id} onClose={() => setPreview(false)} />}</AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#16181d] px-4 py-2.5 text-sm text-white shadow-lg"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </RichRefsContext.Provider>
    </SwatchesContext.Provider>
    </MotionConfig>
  );
}

function ExportMenu({ courseId, onLms, onShareLink, onLti, onTranslate }: { courseId: string; onLms: () => void; onShareLink: () => void; onLti: () => void; onTranslate: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const item = "flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-black/[0.05]";
  return (
    <div ref={ref} className="relative">
      <button className="btn-ghost shrink-0 max-xl:px-2" aria-haspopup="menu" aria-expanded={open} aria-label="Export" title="Export" onClick={() => setOpen((o) => !o)}>
        <Download size={15} /> <span className="max-xl:hidden">Export</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-10 z-40 w-72 rounded-xl border border-line bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]">
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onShareLink())}>
            <span>
              <span className="block text-sm font-semibold">Share link…</span>
              <span className="block text-xs text-ink-2">A public web link, with an optional guestbook and results</span>
            </span>
          </button>
          <a role="menuitem" className={item} href={`/api/courses/${courseId}/export?format=web`} onClick={() => setOpen(false)}>
            <span>
              <span className="block text-sm font-semibold">Website (.zip)</span>
              <span className="block text-xs text-ink-2">Self-contained; opens offline or on any web host</span>
            </span>
          </a>
          <a role="menuitem" className={item} href={`/api/courses/${courseId}/export?format=pdf`} onClick={() => setOpen(false)}>
            <span>
              <span className="block text-sm font-semibold">PDF</span>
              <span className="block text-xs text-ink-2">Printable handout with every interaction expanded</span>
            </span>
          </a>
          <a role="menuitem" className={item} href={`/api/courses/${courseId}/export?format=json`} onClick={() => setOpen(false)}>
            <span>
              <span className="block text-sm font-semibold">Course file (.json)</span>
              <span className="block text-xs text-ink-2">For backups, version control and AI tools</span>
            </span>
          </a>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onLti())}>
            <span>
              <span className="block text-sm font-semibold">LMS link (LTI)…</span>
              <span className="block text-xs text-ink-2">Add it from Moodle, Canvas and others without a package; grades go back</span>
            </span>
          </button>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onLms())}>
            <span>
              <span className="block text-sm font-semibold">LMS package…</span>
              <span className="block text-xs text-ink-2">SCORM 1.2, SCORM 2004, cmi5 or xAPI, with tracking options</span>
            </span>
          </button>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onTranslate())}>
            <span>
              <span className="block text-sm font-semibold">Language and translations…</span>
              <span className="block text-xs text-ink-2">Course language, XLIFF for translators, translated copies</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function LessonCanvasReadOnly({ blocks }: { blocks: Course["lessons"][number]["blocks"] }) {
  return (
    <>
      {blocks.map((b) => (b.type === "continue" ? null : <BlockRenderer key={b.id} block={b} />))}
    </>
  );
}

/** The editor bar's "More" menu on narrow windows (actions that don't fit). */
function MoreMenu({ items, className = "" }: { items: { label: string; icon: React.ReactNode; onSelect?: () => void; href?: string; disabled?: boolean; className?: string }[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])].find((e) => e.offsetParent !== null)?.focus();
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") (setOpen(false), ref.current?.querySelector<HTMLElement>("button")?.focus());
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const els = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])].filter((e) => e.offsetParent !== null);
        const i = els.indexOf(document.activeElement as HTMLElement);
        els[(i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length]?.focus();
      }
    };
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => (window.removeEventListener("mousedown", down), window.removeEventListener("keydown", key));
  }, [open]);
  const item = "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 hover:bg-black/[0.04] hover:text-ink focus:bg-black/[0.04] focus:outline-none";
  return (
    <div ref={ref} className={`relative shrink-0 ${className}`}>
      <button className="btn-ghost px-2" aria-haspopup="menu" aria-expanded={open} aria-label="More" title="More" onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div role="menu" aria-label="More" className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-line bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]">
          {items.map((it) =>
            it.href ? (
              <a key={it.label} role="menuitem" href={it.href} target="_blank" rel="noopener" className={item} onClick={() => setOpen(false)}>
                {it.icon} {it.label}
              </a>
            ) : (
              <button key={it.label} role="menuitem" type="button" disabled={it.disabled} className={`${item} disabled:opacity-50 ${it.className ?? ""}`} onClick={() => (setOpen(false), it.onSelect?.())}>
                {it.icon} {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
