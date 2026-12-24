"use client";

/** The lesson page around the canvas: the themed page with its header, the Manage blocks control, the image-review banner and shortcut hints. */
import { CommentContext, DividerContext, LabelsProvider, numberDividers, RuntimeProvider } from "@carmia/blocks";
import type { ThemeTokens } from "@carmia/design";
import { MotionProvider } from "@carmia/motion";
import type { Course, Lesson } from "@carmia/schema";
import { textDirection } from "@carmia/schema/labels";
import { SquareCheckBig } from "lucide-react";
import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode, type RefObject } from "react";
import { ManageBlocksBar, type ManageBlockActions } from "../ManageBlocksBar";
import type { BlockClipboardActions } from "./use-block-clipboard";
import { lessonEyebrow } from "./derive";

/** The lesson as learners see it (themed, localized), with editable header fields; the canvas goes in `children`. */
export function LessonPage({
  course,
  lesson,
  theme,
  readOnly,
  comments,
  setCourseTitle,
  updateLesson,
  nameNow,
  onNaming,
  children,
}: {
  course: Course;
  lesson: Lesson;
  theme: ThemeTokens;
  readOnly: boolean;
  /** Comment markers on blocks (while the Comments panel is open). */
  comments: ComponentProps<typeof CommentContext.Provider>["value"];
  setCourseTitle: (title: string) => void;
  updateLesson: (patch: { title?: string; authorId?: string | null }) => void;
  /** Just added: put the cursor in its title, with the stand-in words selected. */
  nameNow?: boolean;
  onNaming?: () => void;
  children: ReactNode;
}) {
  const dividers = useMemo(() => numberDividers([lesson]), [lesson]);
  return (
    <div className="cf-theme ed-canvas mx-auto max-w-[1180px] rounded-xl shadow-[0_1px_3px_rgb(0_0_0/0.06),0_20px_50px_-20px_rgb(0_0_0/0.18)]" data-mode={theme.mode} data-surface="page" data-quiz={lesson.type === "quiz" || undefined} data-readonly={readOnly || undefined} lang={course.locale} dir={textDirection(course.locale)}>
      <LabelsProvider labels={course.labels} locale={course.locale} phrases={course.phrases}>
        <MotionProvider tokens={theme.motion}>
          <CommentContext.Provider value={comments}>
            <RuntimeProvider courseId={course.id} banks={course.banks} glossary={course.glossary} footnotes={course.footnotes}>
              <LessonHeader course={course} lesson={lesson} readOnly={readOnly} setCourseTitle={setCourseTitle} updateLesson={updateLesson} nameNow={nameNow} onNaming={onNaming} />
              <DividerContext.Provider value={dividers}>{children}</DividerContext.Provider>
            </RuntimeProvider>
          </CommentContext.Provider>
        </MotionProvider>
      </LabelsProvider>
    </div>
  );
}

/**
 * A title edited in place. It wraps where learners see it wrap and grows with its lines: the hidden copy behind the
 * box has the same words, so it gives the box its height (not every browser can size a text box to its text).
 */
function TitleField({ label, value, readOnly, onChange, field }: { label: string; value: string; readOnly: boolean; onChange: (title: string) => void; field?: RefObject<HTMLTextAreaElement | null> }) {
  return (
    <div className="ed-title cf-lesson-header__title">
      <span aria-hidden>{value || " "}{"\u200b"}</span>
      <textarea
        ref={field}
        rows={1}
        aria-label={label}
        value={value}
        readOnly={readOnly}
        // A title is one line of words, however many it takes on screen: Enter is done, and pasted breaks are spaces.
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (e.preventDefault(), e.currentTarget.blur())}
        onChange={(e) => onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
      />
    </div>
  );
}

function LessonHeader({ course, lesson, readOnly, setCourseTitle, updateLesson, nameNow, onNaming }: { course: Course; lesson: Lesson; readOnly: boolean; setCourseTitle: (title: string) => void; updateLesson: (patch: { title?: string; authorId?: string | null }) => void; nameNow?: boolean; onNaming?: () => void }) {
  const title = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!nameNow || !title.current) return;
    title.current.focus();
    title.current.select();
    onNaming?.();
  }, [nameNow, onNaming]);
  return (
    <header className="cf-lesson-header" data-surface="page" style={{ paddingBottom: 28 /* room for the first block's toolbar under a long title */ }}>
      <div className="cf-lesson-header__inner">
        {course.format === "microlearning" ? (
          <>
            {/* One page: its header is the course's title (and the cover's eyebrow, if any). */}
            <p className="cf-lesson-header__eyebrow">{course.cover.eyebrow || "Microlearning"}</p>
            <TitleField label="Page title" value={course.title} readOnly={readOnly} onChange={setCourseTitle} />
          </>
        ) : (
          <>
            <p className="cf-lesson-header__eyebrow">{lessonEyebrow(course, lesson)}</p>
            <TitleField field={title} label="Lesson title" value={lesson.title} readOnly={readOnly} onChange={(title) => updateLesson({ title })} />
            {course.authors.length > 0 && !readOnly && (
              // A per-lesson author: this lesson's header names one person instead of everyone.
              <label className="mt-2 inline-flex items-center gap-2 font-sans text-[12.5px] text-ink-3">
                Lesson author
                <select className="h-7 rounded-md border border-control bg-white px-1.5 text-[12.5px] text-ink" value={lesson.authorId ?? ""} onChange={(e) => updateLesson({ authorId: e.target.value || null })}>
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
  );
}

/** Above the lesson: the Manage blocks bar while the mode is on, else the button that turns it on. */
export function ManageBlocksControl({
  course,
  lesson,
  managed,
  actions,
  setManaged,
  onStart,
  clipboard,
}: {
  course: Course;
  lesson: Lesson;
  managed: Set<string> | null;
  actions: ManageBlockActions | null;
  setManaged: (ids: Set<string> | null) => void;
  onStart: () => void;
  clipboard?: BlockClipboardActions | null;
}) {
  // The ticked blocks in lesson order.
  const ticked = managed ? lesson.blocks.filter((b) => managed.has(b.id)).map((b) => b.id) : [];
  if (managed && actions)
    return (
      <ManageBlocksBar
        count={managed.size}
        total={lesson.blocks.length}
        lessons={course.lessons.filter((l) => l.id !== lesson.id && l.type !== "quiz").map((l) => ({ id: l.id, title: l.title }))}
        onSelectAll={() => setManaged(new Set(lesson.blocks.map((b) => b.id)))}
        onSelectNone={() => setManaged(new Set())}
        onDone={() => setManaged(null)}
        actions={actions}
        clipboard={clipboard ? { copy: () => clipboard.copy(ticked), cut: () => clipboard.cut(ticked), paste: () => clipboard.paste(ticked.at(-1) ?? null) } : undefined}
      />
    );
  return (
    <div className="mx-auto mb-2 flex max-w-[1180px] justify-end">
      <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-black/[0.05]" onClick={onStart}>
        <SquareCheckBig size={14} /> Manage blocks
      </button>
    </div>
  );
}

/** Image updates are waiting: the course can't be published until they're reviewed. */
export function PendingImagesBanner({ count, canReview, onReview }: { count: number; canReview: boolean; onReview: () => void }) {
  return (
    <div role="status" className="mx-auto mb-4 flex max-w-[1100px] flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13.5px] text-amber-950">
      <span className="flex-1">
        <strong>
          {count} image update{count === 1 ? "" : "s"}
        </strong>{" "}
        {count === 1 ? "is" : "are"} waiting for review. The course can&apos;t be published until {canReview ? "you sign off" : "its owner signs off"}.
      </span>
      <button type="button" className="btn-ghost h-8 border border-amber-300 bg-white px-3 text-[13px]" onClick={onReview}>
        Review images
      </button>
    </div>
  );
}

/** Keyboard shortcuts under the lesson; not on phones (no keyboard), where they'd wrap into a wall of keys. */
export function ShortcutHints() {
  return (
    <p className="mx-auto mt-4 max-w-[1180px] text-center text-xs text-ink-3 max-sm:hidden">
      <kbd>/</kbd> insert · <kbd>↑</kbd>
      <kbd>↓</kbd> select · <kbd>Alt</kbd>+<kbd>↑</kbd>
      <kbd>↓</kbd> move · <kbd>Ctrl</kbd>+<kbd>C</kbd> <kbd>X</kbd> <kbd>V</kbd> copy, cut, paste · <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate · <kbd>Del</kbd> delete · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo
    </p>
  );
}
