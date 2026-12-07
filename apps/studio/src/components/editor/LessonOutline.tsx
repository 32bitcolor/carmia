"use client";

import type { Lesson } from "@courseforge/schema";

/** What the lesson list shows of a lesson. A summary (not the lesson) so editing a block's content leaves it unchanged. */
export interface OutlineLesson {
  id: string;
  title: string;
  section?: string;
  type: Lesson["type"];
  blocks: number;
  questions: number;
  random: boolean;
}
export const outlineOf = (l: Lesson): OutlineLesson => ({
  id: l.id,
  title: l.title,
  ...(l.section !== undefined && { section: l.section }),
  type: l.type,
  blocks: l.blocks.length,
  questions: l.quiz?.questions.length ?? 0,
  random: !!l.quiz?.draws.length,
});
import { BookA, BookmarkPlus, Copy, FileText, GripVertical, Heading, LayoutTemplate, Library, ListChecks, MoreHorizontal, Pencil, Plus, Trash2, X } from "lucide-react";
import { AnimatePresence, Reorder, motion, useDragControls } from "motion/react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { BlockPicker } from "./BlockPicker";

export interface OutlineActions {
  select: (id: string) => void;
  add: () => void;
  addQuiz: () => void;
  /** A new lesson after the current one, made from a template (named after it). */
  addFromTemplate: (templateId: string) => void;
  /** A new section (with a first lesson in it) after the current lesson. */
  addSection: () => void;
  openBanks: () => void;
  openGlossary: () => void;
  rename: (id: string, title: string) => void;
  /** Start (or rename) a section at this lesson; null removes it. */
  setSection: (id: string, title: string | null) => void;
  duplicate: (id: string) => void;
  saveTemplate: (id: string) => void;
  remove: (id: string) => void;
  move: (id: string, toIndex: number) => void;
}

function LessonMenu({ onRename, onSection, onRemoveSection, hasSection, onDuplicate, onSaveTemplate, onDelete, canDelete, onClose }: { onRename: () => void; onSection: () => void; onRemoveSection: () => void; hasSection: boolean; onDuplicate: () => void; onSaveTemplate: () => void; onDelete: () => void; canDelete: boolean; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    ref.current?.querySelector("button")?.focus();
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const item = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-ink-2 hover:bg-black/[0.05] disabled:opacity-40";
  return (
    <motion.div
      ref={ref}
      role="menu"
      initial={{ opacity: 0, scale: 0.96, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 600, damping: 36 }}
      className="absolute right-1 top-9 z-30 w-48 rounded-lg border border-line bg-white p-1 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]"
    >
      <button role="menuitem" className={item} onClick={onRename}>
        <Pencil size={14} /> Rename
      </button>
      <button role="menuitem" className={item} onClick={onSection}>
        <Heading size={14} /> {hasSection ? "Rename section" : "Start a section here"}
      </button>
      {hasSection && (
        <button role="menuitem" className={item} onClick={onRemoveSection}>
          <X size={14} /> Remove section heading
        </button>
      )}
      <button role="menuitem" className={item} onClick={onDuplicate}>
        <Copy size={14} /> Duplicate
      </button>
      <button role="menuitem" className={item} onClick={onSaveTemplate}>
        <BookmarkPlus size={14} /> Save blocks as template
      </button>
      {confirm ? (
        <button role="menuitem" className={`${item} bg-red-50 font-semibold text-red-700 hover:bg-red-100`} onClick={onDelete}>
          <Trash2 size={14} /> Click again to delete
        </button>
      ) : (
        <button role="menuitem" className={`${item} hover:text-red-700`} disabled={!canDelete} title={canDelete ? undefined : "A course needs at least one lesson"} onClick={() => setConfirm(true)}>
          <Trash2 size={14} /> Delete…
        </button>
      )}
    </motion.div>
  );
}

/** One lesson in the list. Memoised: while typing, only the row of the lesson being edited re-renders (its callbacks are stable and take the lesson id). */
const LessonRow = memo(function LessonRow({ lesson, index, active, total, actions, readOnly, onDragEnd, editSection = false, onSectionEdited }: { lesson: OutlineLesson; index: number; active: boolean; total: number; actions: OutlineActions; readOnly: boolean; onDragEnd: (id: string) => void; editSection?: boolean; onSectionEdited?: () => void }) {
  const controls = useDragControls();
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(lesson.title);
  const [sectionEditing, setSectionEditing] = useState(false);
  const [sectionDraft, setSectionDraft] = useState(lesson.section ?? "");
  const commitSection = () => {
    setSectionEditing(false);
    const t = sectionDraft.trim();
    if (t !== (lesson.section ?? "")) actions.setSection(lesson.id, t || null);
  };
  const commit = () => {
    setEditing(false);
    const t = draft.trim();
    if (t && t !== lesson.title) actions.rename(lesson.id, t);
    else setDraft(lesson.title);
  };
  useEffect(() => {
    if (!editing) setDraft(lesson.title);
  }, [lesson.title, editing]);
  // A section just added from "+ Section": name it straight away.
  useEffect(() => {
    if (!editSection) return;
    setSectionDraft(lesson.section ?? "");
    setSectionEditing(true);
    onSectionEdited?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editSection]);

  return (
    <Reorder.Item value={lesson.id} as="li" dragListener={false} dragControls={controls} onDragEnd={() => onDragEnd(lesson.id)} className="group relative list-none" layout="position" transition={{ type: "spring", stiffness: 500, damping: 40 }}>
      {sectionEditing ? (
        <input
          autoFocus
          aria-label="Section title"
          placeholder="Section title"
          onFocus={(e) => e.currentTarget.select()}
          className="mb-1 mt-3 w-full rounded-md border border-accent bg-white px-2 py-1 text-[11px] font-semibold uppercase tracking-wide outline-none ring-2 ring-accent/15"
          value={sectionDraft}
          onChange={(e) => setSectionDraft(e.target.value)}
          onBlur={commitSection}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitSection();
            if (e.key === "Escape") (setSectionDraft(lesson.section ?? ""), setSectionEditing(false));
          }}
        />
      ) : (
        lesson.section &&
        (readOnly ? (
          <h3 className={`px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3 ${index === 0 ? "pt-0.5" : "pt-3"}`}>
            <span className="sr-only">Section: </span>
            {lesson.section}
          </h3>
        ) : (
          <div className={`group/section flex items-center gap-1 ${index === 0 ? "pt-0.5" : "pt-3"}`}>
            <h3 className="min-w-0 flex-1">
              <button
                type="button"
                title="Rename section"
                className="block min-h-6 w-full truncate rounded px-2 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-3 hover:bg-black/[0.04] hover:text-ink"
                onClick={() => (setSectionDraft(lesson.section ?? ""), setSectionEditing(true))}
              >
                <span className="sr-only">Section: </span>
                {lesson.section}
              </button>
            </h3>
            <button type="button" aria-label={`Remove section ${lesson.section} (its lessons stay)`} title="Remove section (its lessons stay)" className="grid size-6 shrink-0 place-items-center rounded text-ink-3 opacity-0 transition hover:bg-black/5 hover:text-ink focus:opacity-100 group-hover/section:opacity-100" onClick={() => actions.setSection(lesson.id, null)}>
              <X size={13} />
            </button>
          </div>
        ))
      )}
      <div className={`flex items-start gap-1 rounded-lg pr-1 transition ${active ? "bg-accent/10" : "hover:bg-black/[0.04]"}`}>
        {!readOnly && (
          <button type="button" aria-label={`Drag to reorder ${lesson.title}`} className="mt-2 grid h-6 w-4 shrink-0 cursor-grab touch-none place-items-center text-ink-3 opacity-0 transition group-hover:opacity-100 focus:opacity-100" onPointerDown={(e) => controls.start(e)}>
            <GripVertical size={13} />
          </button>
        )}
        {editing ? (
          <input
            autoFocus
            aria-label="Lesson title"
            className="my-1.5 min-w-0 flex-1 rounded-md border border-accent bg-white px-1.5 py-1 text-sm outline-none ring-2 ring-accent/15"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") (setDraft(lesson.title), setEditing(false));
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => actions.select(lesson.id)}
            onDoubleClick={() => !readOnly && setEditing(true)}
            aria-current={active ? "page" : undefined}
            className={`flex min-w-0 flex-1 items-start gap-2 py-2 text-left text-sm ${readOnly ? "pl-2" : ""} ${active ? "font-semibold text-ink" : "text-ink-2"}`}
          >
            <span className="mt-px w-4 shrink-0 text-right text-xs tabular-nums text-ink-3">{index + 1}</span>
            <span className="min-w-0">
              <span className="block truncate">{lesson.title}</span>
              <span className="block text-xs font-normal text-ink-3">
                {lesson.type === "quiz" ? (
                  <span className="inline-flex items-center gap-1">
                    <ListChecks size={11} /> Quiz · {lesson.questions} question{lesson.questions === 1 ? "" : "s"}
                    {lesson.random ? " + random" : ""}
                  </span>
                ) : (
                  <>
                    {lesson.blocks} block{lesson.blocks === 1 ? "" : "s"}
                  </>
                )}
              </span>
            </span>
          </button>
        )}
        {!readOnly && !editing && (
          <button type="button" aria-label={`Lesson options for ${lesson.title}`} aria-haspopup="menu" aria-expanded={menu} className="mt-1.5 grid size-7 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition hover:bg-black/5 group-hover:opacity-100 focus:opacity-100 aria-expanded:opacity-100" onClick={() => setMenu((m) => !m)}>
            <MoreHorizontal size={15} />
          </button>
        )}
      </div>
      <AnimatePresence>
        {menu && (
          <LessonMenu
            canDelete={total > 1}
            onClose={() => setMenu(false)}
            onRename={() => (setMenu(false), setEditing(true))}
            hasSection={!!lesson.section}
            onSection={() => (setMenu(false), setSectionDraft(lesson.section ?? ""), setSectionEditing(true))}
            onRemoveSection={() => (setMenu(false), actions.setSection(lesson.id, null))}
            onDuplicate={() => (setMenu(false), actions.duplicate(lesson.id))}
            onSaveTemplate={() => (setMenu(false), actions.saveTemplate(lesson.id))}
            onDelete={() => (setMenu(false), actions.remove(lesson.id))}
          />
        )}
      </AnimatePresence>
    </Reorder.Item>
  );
});

/** Lesson list: select, drag to reorder, double-click or menu to rename, duplicate, delete. Memoised (see OutlineLesson). */
export const LessonOutline = memo(function LessonOutline({ lessons, activeId, actions, readOnly, bankCount = 0, banksActive = false, glossaryCount = 0, glossaryActive = false, micro = false }: { lessons: OutlineLesson[]; activeId: string; actions: OutlineActions; readOnly: boolean; bankCount?: number; banksActive?: boolean; glossaryCount?: number; glossaryActive?: boolean; micro?: boolean }) {
  const ids = lessons.map((l) => l.id);
  const [order, setOrder] = useState(ids);
  const dragging = useRef(false);
  const key = ids.join(",");
  useEffect(() => {
    if (!dragging.current) setOrder(ids);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const visible = order.filter((id) => byId.has(id));
  // "+ Section" adds a lesson that starts a section; name it as soon as it's the active lesson.
  const [pendingSection, setPendingSection] = useState(false);
  const [fromTemplate, setFromTemplate] = useState(false);
  const [editSectionId, setEditSectionId] = useState<string | null>(null);
  const sectionEdited = useCallback(() => setEditSectionId(null), []);
  // Stable for the memoised rows; reads the order as it is when the drag ends.
  const latest = useRef({ order, ids });
  latest.current = { order, ids };
  const dragEnd = useCallback(
    (id: string) => {
      dragging.current = false;
      const to = latest.current.order.indexOf(id);
      if (to !== latest.current.ids.indexOf(id)) actions.move(id, to);
    },
    [actions],
  );
  useEffect(() => {
    if (pendingSection && byId.get(activeId)?.section) (setEditSectionId(activeId), setPendingSection(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSection, activeId, key]);

  return (
    <nav aria-label="Lessons" className="min-h-0 overflow-y-auto border-r border-line bg-white p-3">
      {micro ? (
        <>
          {/* Microlearning is one page: no lesson list, no lessons or quizzes to add. */}
          <p className="px-2 pb-2 text-[11px] font-semibold tracking-wide text-ink-3">MICROLEARNING</p>
          <button
            className={`btn-ghost w-full justify-start px-2 ${!banksActive && !glossaryActive ? "bg-accent/10 text-ink" : "text-ink-2"}`}
            aria-current={!banksActive && !glossaryActive ? "page" : undefined}
            onClick={() => lessons[0] && actions.select(lessons[0].id)}
          >
            <FileText size={15} /> Page
            <span className="ml-auto text-xs tabular-nums text-ink-3">
              {lessons[0]?.blocks ?? 0} block{lessons[0]?.blocks === 1 ? "" : "s"}
            </span>
          </button>
          {lessons.length > 1 && <p className="mt-2 px-2 text-[12px] leading-snug text-amber-700">Only the first of {lessons.length} lessons shows. Convert to a course in Design to use them all.</p>}
        </>
      ) : (
        <>
      <p className="px-2 pb-2 text-[11px] font-semibold tracking-wide text-ink-3">LESSONS</p>
      <Reorder.Group
        axis="y"
        values={visible}
        onReorder={(o) => {
          dragging.current = true;
          setOrder(o);
        }}
        as="ol"
        className="space-y-0.5"
      >
        {visible.map((id, i) => (
          <LessonRow
            key={id}
            lesson={byId.get(id)!}
            index={i}
            total={visible.length}
            active={id === activeId}
            actions={actions}
            readOnly={readOnly}
            editSection={editSectionId === id}
            onSectionEdited={sectionEdited}
            onDragEnd={dragEnd}
          />
        ))}
      </Reorder.Group>
      {!readOnly && (
        <div className="mt-2 space-y-0.5">
          <button className="btn-ghost h-8 w-full justify-start px-2 text-[13px] text-ink-3" onClick={actions.add} title="Add a lesson after the current one">
            <Plus size={15} /> Add lesson
          </button>
          <div className="relative">
            <button className="btn-ghost h-8 w-full justify-start px-2 text-[13px] text-ink-3" aria-expanded={fromTemplate} onClick={() => setFromTemplate((o) => !o)} title="Add a lesson made from a template after the current one">
              <LayoutTemplate size={15} /> Add lesson from template
            </button>
            {fromTemplate && (
              <div className="absolute left-0 top-9 z-40">
                <BlockPicker
                  templatesOnly
                  label="Add lesson from template"
                  onPick={() => {}}
                  onClose={() => setFromTemplate(false)}
                  onPickTemplate={(id) => (setFromTemplate(false), actions.addFromTemplate(id))}
                />
              </div>
            )}
          </div>
          <button className="btn-ghost h-8 w-full justify-start px-2 text-[13px] text-ink-3" onClick={actions.addQuiz} title="Add a quiz after the current lesson">
            <ListChecks size={15} /> Add quiz
          </button>
          <button className="btn-ghost h-8 w-full justify-start px-2 text-[13px] text-ink-3" onClick={() => (setPendingSection(true), actions.addSection())} title="Add a section heading (it groups the lessons below it) after the current lesson">
            <Heading size={15} /> Add section
          </button>
        </div>
      )}
        </>
      )}
      <div className="mt-4 border-t border-line pt-3">
        <button className={`btn-ghost w-full justify-start px-2 ${banksActive ? "bg-black/[0.05] text-ink" : "text-ink-2"}`} onClick={actions.openBanks} aria-current={banksActive ? "page" : undefined}>
          <Library size={15} /> Question banks
          {bankCount > 0 && <span className="ml-auto text-xs tabular-nums text-ink-3">{bankCount}</span>}
        </button>
        <button className={`btn-ghost w-full justify-start px-2 ${glossaryActive ? "bg-black/[0.05] text-ink" : "text-ink-2"}`} onClick={actions.openGlossary} aria-current={glossaryActive ? "page" : undefined}>
          <BookA size={15} /> Glossary and notes
          {glossaryCount > 0 && <span className="ml-auto text-xs tabular-nums text-ink-3">{glossaryCount}</span>}
        </button>
      </div>
    </nav>
  );
});
