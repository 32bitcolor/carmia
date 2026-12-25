"use client";

/** The course editor: connects to the course, wires the editor's state and actions together and lays out its parts. */
import { CodeFrameContext, EditingProvider } from "@carmia/blocks";
import { addBank, deleteBank, setBlockDefaults, setCourseFields, updateLesson, editTable, TABLE_MAX } from "@carmia/collab";
import { MotionConfig } from "motion/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { share } from "@/lib/structural-share";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences";
import type { BlockDefaults, Course } from "@carmia/schema";
import { LessonCanvas } from "./LessonCanvas";
import { LessonOutline, outlineOf } from "./LessonOutline";
import { StarterProvider } from "./MediaStarter";
import { TableToolsProvider, type EditTable } from "./TableTools";
import { ThemePicker, type KitOption } from "./ThemePicker";
import { SwatchesContext } from "./swatches";
import { BanksEditor, QuizEditor } from "./QuizEditor";
import { GlossaryEditor } from "./GlossaryEditor";
import { HeadingLanguage } from "./HeadingLanguage";
import { RichRefsContext } from "./rich-refs";
import { LessonCanvasReadOnly } from "./EditorMenus";
import { useCourseDoc, useWide } from "./use-course-doc";
import { useEditGuards, useLatest } from "./workspace/use-edit-guards";
import { Toast, useToast } from "./workspace/Toast";
import { useWorkspaceNav } from "./workspace/use-workspace-nav";
import { useDialogs, useSidePanels } from "./workspace/use-workspace-panels";
import { useCourseComments, useImageReview } from "./workspace/use-review-feeds";
import { useCourseTheme, deckFirstSlide, peerHighlightCss } from "./workspace/derive";
import { useBlockActions, useSaveTemplate } from "./workspace/use-block-actions";
import { useOutlineActions } from "./workspace/use-outline-actions";
import { useFormOps, usePhrases, useRichRefsValue } from "./workspace/use-form-ops";
import { useManageBlocks } from "./workspace/use-manage-blocks";
import { useBankLibrary } from "./workspace/use-bank-library";
import { useEditorShortcuts } from "./workspace/use-editor-shortcuts";
import { useBlockClipboard } from "./workspace/use-block-clipboard";
import { EditorTopBar } from "./workspace/EditorTopBar";
import { useAssistantChanges } from "./workspace/use-assistant-changes";
import { LessonPage, ManageBlocksControl, PendingImagesBanner, ShortcutHints } from "./workspace/LessonPane";
import { SidePanelsHost, visiblePanels } from "./workspace/SidePanelsHost";
import { WorkspaceDialogs } from "./workspace/WorkspaceDialogs";
import { useDeckEditor } from "./deck/use-deck-editor";
import { useSettled } from "./workspace/use-settled";
import { DeckEditor, DeckViewToggle } from "./deck/DeckEditor";

export function CourseWorkspace({ courseId, collabUrl, user, kits = [], prefs = DEFAULT_PREFERENCES, startWithComments = false, startWithShare = false, startAt, access = "edit" }: { courseId: string; startAt?: { lessonId: string; blockId?: string }; collabUrl: string; user: { id: string; name: string; role: string }; kits?: KitOption[]; prefs?: Preferences; startWithComments?: boolean; startWithShare?: boolean; access?: "view" | "edit" | "manage" }) {
  const { doc, course, status, synced, peers, provider, undo, stack } = useCourseDoc(courseId, collabUrl, user);
  const readOnly = user.role === "VIEWER";

  // ---------------------------------------------------------------- where the editor is, and what's open
  const { lessonId, setLessonId, selectedId, setSelectedId, view, setView, showIssue, showComment, showHit } = useWorkspaceNav(course, provider, startAt);
  // Narrow windows (below 1024px): the lesson list is a drawer and side panels slide over the canvas.
  const wide = useWide();
  // The Settings panel opens for a new selection once the pointer is released (the click isn't lost under it).
  const settledSelection = useSettled(selectedId);
  const panels = useSidePanels({ openSettingsOnSelect: prefs.openSettingsOnSelect, startWithComments, wide, selectedId, lessonId, view });
  const dialogs = useDialogs({ review: startWithShare && access !== "view" });
  const [commentTarget, setCommentTarget] = useState<string | null>(null);
  const [pickerAt, setPickerAt] = useState<number | null>(null);
  const { imageReview, loadImageReview, pendingImages } = useImageReview(courseId, panels.setImagesOpen);
  const { comments, loadComments, openComments, commentCounts } = useCourseComments(courseId);

  // ---------------------------------------------------------------- the course as the editor sees it
  const lesson = course?.lessons.find((l) => l.id === lessonId) ?? course?.lessons[0];
  const selected = lesson?.blocks.find((b) => b.id === selectedId) ?? null;
  // The latest course and lesson for actions to read when they run. Actions built once (not per change)
  // stay the same objects while typing, so memoized lists and blocks don't re-render on every keystroke.
  const liveCourse = useLatest(course);
  const liveLesson = useLatest(lesson);
  // The lesson list's summaries, shared with the previous render: unchanged while typing in a block.
  const outlinePrev = useRef<ReturnType<typeof outlineOf>[]>([]);
  const outlineLessons = (outlinePrev.current = share(outlinePrev.current, course ? course.lessons.map(outlineOf) : []));
  const { theme, css, swatches } = useCourseTheme(course);

  // ---------------------------------------------------------------- editing
  const { toast, show: notify, fail } = useToast();
  const { safe, step } = useEditGuards(undo, fail);
  const assistant = useAssistantChanges({ courseId, doc, provider, peers, enabled: !readOnly && synced, step, notify, fail });
  const saveTemplate = useSaveTemplate(liveLesson, notify, fail);
  const { actions, uploads, starters } = useBlockActions({ doc, lessonKey: lesson?.id, liveLesson, safe, step, fail, show: notify, select: setSelectedId, saveTemplate });
  const starting = useMemo(() => ({ starters, uploads }), [starters, uploads]);
  const changeTable: EditTable = useCallback(
    (blockId, edit) => {
      let done = false;
      step(
        safe(() => {
          if (!editTable(doc, blockId, edit)) notify(`A table holds up to ${TABLE_MAX.row} rows and ${TABLE_MAX.col} columns, so some of those cells were left out.`, 5000);
          done = true;
        }),
      )();
      return done;
    },
    [doc, safe, step, notify],
  );
  const [toName, setToName] = useState<string | null>(null);
  const outline = useOutlineActions({ titleNext: setToName, doc, enabled: !!course && !!lesson, liveCourse, liveLesson, safe, step, fail, saveTemplate, setLessonId, setSelectedId, setView });
  const { bridge, ops, lessonOps, courseOps, bankOps } = useFormOps({ doc, selected, lesson, safe, step });
  const setPhrase = usePhrases({ doc, liveCourse, safe, step });
  const richRefs = useRichRefsValue({ doc, fontsLocked: !!course?.theme.kit?.locks.includes("typography"), glossary: course?.glossary, outlineLessons, readOnly, safe, step });
  const library = useBankLibrary({ doc, course, view, safe, step, fail, notify });
  const { managed, setManaged, manageState, manageActions } = useManageBlocks({ doc, course, lesson, safe, step, notify, saveTemplate });
  const { show: showDialog } = dialogs;
  const openFind = useCallback(() => showDialog("find"), [showDialog]);
  const overlayOpen = dialogs.is("preview") || dialogs.is("scenarioMap") || dialogs.is("canvasEditor");
  const clipboard = useBlockClipboard({ doc, liveCourse, lesson, selectedId, managed, enabled: !readOnly && !overlayOpen && view === "lesson", safe, step, notify, fail, select: setSelectedId, setManaged });
  // Training Decks: one slide at a time (or the stacked lesson), with the notes underneath.
  const deck = useDeckEditor({
    doc,
    course,
    lesson,
    userId: user.id,
    active: course?.format === "deck" && view === "lesson" && !!lesson && lesson.type !== "quiz",
    readOnly,
    overlayOpen,
    selectedId,
    setSelectedId,
    setLessonId,
    setPickerAt,
    base: actions,
    safe,
    step,
    notify,
  });
  useEditorShortcuts({
    undo,
    actions,
    lesson,
    selectedId,
    readOnly,
    overlayOpen,
    managed,
    manageActions,
    onFind: openFind,
    setManaged,
    setPickerAt,
    setSelectedId,
  });

  if (!synced || !course || !lesson || !theme || !actions || !outline) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm text-ink-3" role="status">
        {status === "disconnected" ? "Can't reach the collaboration server. Retrying…" : "Opening course…"}
      </div>
    );
  }

  const visible = visiblePanels(panels, { hasImageReview: !!imageReview, hasSelection: !!selected && !!ops && settledSelection !== null, readOnly });
  const setCourseTitle = (title: string) => safe(setCourseFields)(doc, { title });
  const setCourse = (patch: Record<string, unknown>) => step(safe(setCourseFields))(doc, patch);
  const setDefaults = (d: BlockDefaults, applyTo?: string[]) => step(safe(setBlockDefaults))(doc, d, applyTo);

  return (
    <CodeFrameContext.Provider value="/code-frame.html">
    <MotionConfig reducedMotion={prefs.reduceMotion === "always" ? "always" : "user"}>
    <SwatchesContext.Provider value={swatches}>
    <StarterProvider value={starting}>
    <TableToolsProvider value={changeTable}>
    <RichRefsContext.Provider value={richRefs}>
    <div className="grid h-dvh grid-rows-[56px_1fr]">
      <EditorTopBar courseId={courseId} course={course} doc={doc} kits={kits} readOnly={readOnly} wide={wide} status={status} peers={peers} undo={undo} stack={stack} assistant={assistant} openComments={openComments} panels={panels} dialogs={dialogs} setTitle={setCourseTitle} onError={fail} />

      <div className={`grid min-h-0 grid-cols-1 [&>*]:min-w-0 ${visible.any ? (panels.commentsOpen || panels.checkOpen ? "lg:grid-cols-[248px_1fr_360px]" : "lg:grid-cols-[248px_1fr_330px]") : "lg:grid-cols-[248px_1fr]"}`}>
        {/* Narrow windows: a backdrop behind the lesson drawer or a side panel; selecting it closes them. */}
        {!wide && (panels.outlineOpen || visible.any) && <div className="fixed inset-x-0 bottom-0 top-14 z-30 bg-black/30" aria-hidden onClick={panels.closeAll} />}

        {/* ------------------------------------------------------------ outline */}
        <div className={wide ? "grid min-h-0" : panels.outlineOpen ? "fixed bottom-0 left-0 top-14 z-40 grid w-[min(300px,85vw)] shadow-2xl" : "hidden"}>
        <LessonOutline micro={course.format === "microlearning"} lessons={outlineLessons} activeId={view === "lesson" ? lesson.id : ""} actions={outline} readOnly={readOnly} bankCount={course.banks.length} banksActive={view === "banks"} glossaryCount={course.glossary.length + course.footnotes.length} glossaryActive={view === "glossary"} />
        </div>

        {/* ------------------------------------------------------------- canvas */}
        <main
          className={deck.slideView ? "min-h-0 overflow-hidden bg-canvas" : "min-h-0 overflow-y-auto bg-canvas px-6 py-6 max-md:px-3 max-md:py-4 max-sm:px-1.5"}
          aria-label="Lesson canvas"
          onPointerDown={(e) => e.target === e.currentTarget && setSelectedId(null)}
        >
          <style>{css}</style>
          {pendingImages > 0 && !visible.showImages && <PendingImagesBanner count={pendingImages} canReview={!!imageReview?.canReview} onReview={panels.openImages} />}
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
          ) : deck.slideView ? (
            <>
              <style>{peerHighlightCss(peers)}</style>
              <DeckEditor
                deck={deck}
                course={course}
                lesson={lesson}
                theme={theme}
                readOnly={readOnly}
                bridge={bridge}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onOpenSettings={panels.openSettings}
                pickerAt={pickerAt}
                setPickerAt={setPickerAt}
                uploads={uploads}
                comments={panels.commentsOpen ? { counts: commentCounts, active: commentTarget ?? undefined, onComment: (id) => (setCommentTarget(id), setSelectedId(id)) } : null}
                peers={peers}
                updateLesson={(patch) => safe(updateLesson)(doc, lesson.id, patch)}
              />
            </>
          ) : (
            <>
              <style>{peerHighlightCss(peers)}</style>
              {course.format === "deck" && lesson.type !== "quiz" && <div className="mx-auto mb-2 flex max-w-[1180px]"><DeckViewToggle view={deck.view} onChange={deck.setView} /></div>}
              {!readOnly && lesson.type !== "quiz" && lesson.blocks.length > 0 && (
                <ManageBlocksControl course={course} lesson={lesson} managed={managed} actions={manageActions} setManaged={setManaged} clipboard={clipboard} onStart={() => (setManaged(new Set()), setSelectedId(null), panels.setInspector(false))} />
              )}
              <LessonPage
                course={course}
                lesson={lesson}
                theme={theme}
                readOnly={readOnly}
                comments={panels.commentsOpen ? { counts: commentCounts, active: commentTarget ?? undefined, onComment: (id) => (setCommentTarget(id), setSelectedId(id)) } : null}
                setCourseTitle={setCourseTitle}
                updateLesson={(patch) => safe(updateLesson)(doc, lesson.id, patch)}
                nameNow={toName === lesson.id}
                onNaming={() => setToName(null)}
              >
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
                      onOpenSettings={panels.openSettings}
                      pickerAt={pickerAt}
                      setPickerAt={setPickerAt}
                      manage={manageState}
                      firstSlide={deckFirstSlide(course, lesson)}
                      uploads={uploads}
                      clipboard={clipboard ?? undefined}
                      intro={lesson.type === "quiz"}
                    />
                  </EditingProvider>
                )}
              </LessonPage>
              {lesson.type === "quiz" && lessonOps && <QuizEditor lesson={lesson} lessons={course.lessons.filter((l) => l.id !== lesson.id).map((l) => ({ id: l.id, title: l.title }))} banks={course.banks} ops={lessonOps} readOnly={readOnly} onPreview={() => dialogs.show("preview")} onOpenBanks={() => setView("banks")} />}
              {prefs.shortcutHints && <ShortcutHints />}
            </>
          )}
        </main>

        {/* Side panels: a column on wide windows, a sheet over the canvas on narrow ones. */}
        <SidePanelsHost
          wide={wide}
          visible={visible}
          panels={panels}
          dialogs={dialogs}
          courseId={courseId}
          course={course}
          theme={theme}
          readOnly={readOnly}
          imageReview={imageReview}
          onImagesChanged={loadImageReview}
          comments={comments}
          reloadComments={loadComments}
          commentTarget={commentTarget}
          setCommentTarget={setCommentTarget}
          selected={selected}
          ops={ops}
          setCourse={setCourse}
          setDefaults={setDefaults}
          themePicker={<ThemePicker doc={doc} theme={course.theme} kits={kits} readOnly={readOnly} onError={fail} />}
          showIssue={showIssue}
          showComment={showComment}
          deckSlideView={deck.slideView}
        />
      </div>
      <WorkspaceDialogs
        dialogs={dialogs}
        doc={doc}
        undo={undo}
        courseId={courseId}
        course={course}
        lessonId={lesson.id}
        theme={theme}
        kits={kits}
        readOnly={readOnly}
        role={user.role}
        selected={selected}
        ops={ops}
        setCourse={setCourse}
        setDefaults={setDefaults}
        setTracking={step(safe((patch: Partial<Course["tracking"]>) => setCourseFields(doc, { tracking: patch })))}
        onError={fail}
        onReviewClosed={() => void loadComments()}
        onShowHit={showHit}
        onShowBlock={showIssue}
      />

      {course && !readOnly && !overlayOpen && <HeadingLanguage phrases={course.phrases} onSet={setPhrase} />}
      <Toast text={toast} />
    </div>
    </RichRefsContext.Provider>
    </TableToolsProvider>
    </StarterProvider>
    </SwatchesContext.Provider>
    </MotionConfig>
    </CodeFrameContext.Provider>
  );
}
