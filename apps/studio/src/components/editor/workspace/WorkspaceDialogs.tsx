"use client";

/** The editor's dialogs and full-screen overlays (scenario map, canvas editor, sharing, export, theme mode, preview). */
import type { Y } from "@carmia/collab";
import type { ThemeTokens } from "@carmia/design";
import type { Block, BlockDefaults, Course } from "@carmia/schema";
import { AnimatePresence } from "motion/react";
import type { ComponentProps } from "react";
import type { FormOps } from "../SchemaForm";
import type { KitOption } from "../ThemePicker";
import type { Dialogs } from "./use-workspace-panels";
import { later, useLoadTheRest } from "../../later";

const ShareCourseDialog = later(() => import("../../library/ShareCourseDialog").then((m) => m.ShareCourseDialog));
const ReviewDialog = later(() => import("../../review/ReviewDialog").then((m) => m.ReviewDialog));
const CourseThemeMode = later(() => import("../../theme/CourseThemeMode").then((m) => m.CourseThemeMode));
const AltTextDialog = later(() => import("../AltTextDialog").then((m) => m.AltTextDialog));
const CanvasEditor = later(() => import("../CanvasEditor").then((m) => m.CanvasEditor));
const FindReplaceDialog = later(() => import("../FindReplaceDialog").then((m) => m.FindReplaceDialog));
const LmsExportDialog = later(() => import("../LmsExportDialog").then((m) => m.LmsExportDialog));
const LtiLinkDialog = later(() => import("../LtiLinkDialog").then((m) => m.LtiLinkDialog));
const PreviewOverlay = later(() => import("../PreviewOverlay").then((m) => m.PreviewOverlay));
const ScenarioMap = later(() => import("../ScenarioMap").then((m) => m.ScenarioMap));
const ShareLinkDialog = later(() => import("../ShareLinkDialog").then((m) => m.ShareLinkDialog));
const SnapshotsDialog = later(() => import("../SnapshotsDialog").then((m) => m.SnapshotsDialog));
const SourceContentDialog = later(() => import("../SourceContentDialog").then((m) => m.SourceContentDialog));
const TranslationsDialog = later(() => import("../TranslationsDialog").then((m) => m.TranslationsDialog));

export function WorkspaceDialogs({
  dialogs,
  doc,
  undo,
  courseId,
  course,
  lessonId,
  theme,
  kits,
  readOnly,
  role,
  selected,
  ops,
  setCourse,
  setDefaults,
  setTracking,
  onError,
  onReviewClosed,
  onShowHit,
  onShowBlock,
}: {
  dialogs: Dialogs;
  doc: Y.Doc;
  undo: Y.UndoManager | null;
  courseId: string;
  course: Course;
  /** The open lesson (theme mode and preview start there). */
  lessonId: string;
  theme: ThemeTokens;
  kits: KitOption[];
  readOnly: boolean;
  role: string;
  selected: Block | null;
  ops: FormOps | null;
  setCourse: (patch: Record<string, unknown>) => void;
  setDefaults: (defaults: BlockDefaults, applyTo?: string[]) => void;
  setTracking: (patch: Partial<Course["tracking"]>) => void;
  onError: (e: unknown) => void;
  onReviewClosed: () => void;
  /** Go to a lesson, and a block in it. */
  onShowBlock: (lessonId?: string, blockId?: string) => void;
  onShowHit: ComponentProps<typeof FindReplaceDialog>["onShow"];
}) {
  const { is, hide } = dialogs;
  useLoadTheRest();
  return (
    <>
      {is("scenarioMap") && selected?.type === "scenario" && ops && <ScenarioMap block={selected} ops={ops} readOnly={readOnly} onClose={() => hide("scenarioMap")} />}
      {is("canvasEditor") && selected?.type === "canvas" && ops && theme && <CanvasEditor block={selected} ops={ops} readOnly={readOnly} theme={theme} lessons={course.lessons.map((l) => ({ id: l.id, title: l.title }))} onClose={() => hide("canvasEditor")} />}

      <AnimatePresence>{is("people") && <ShareCourseDialog verb="Collaborate on" courseId={courseId} onClose={() => hide("people")} />}</AnimatePresence>
      <AnimatePresence>{is("review") && <ReviewDialog courseId={courseId} courseTitle={course.title} onClose={() => (hide("review"), onReviewClosed())} />}</AnimatePresence>
      <AnimatePresence>{is("snapshots") && <SnapshotsDialog courseId={courseId} readOnly={readOnly} onClose={() => hide("snapshots")} />}</AnimatePresence>
      <AnimatePresence>{is("sources") && <SourceContentDialog courseId={courseId} readOnly={readOnly} onClose={() => hide("sources")} />}</AnimatePresence>
      <AnimatePresence>{is("find") && <FindReplaceDialog doc={doc} course={course} readOnly={readOnly} onClose={() => hide("find")} onShow={(h) => (onShowHit(h), hide("find"))} />}</AnimatePresence>
      <AnimatePresence>{is("altText") && <AltTextDialog doc={doc} course={course} readOnly={readOnly} onError={onError} onShow={onShowBlock} onClose={() => hide("altText")} />}</AnimatePresence>
      <AnimatePresence>{is("translate") && <TranslationsDialog course={course} readOnly={readOnly} onClose={() => hide("translate")} />}</AnimatePresence>
      <AnimatePresence>{is("shareLink") && <ShareLinkDialog courseId={courseId} courseLocale={course.locale || "en"} readOnly={readOnly} onClose={() => hide("shareLink")} />}</AnimatePresence>
      <AnimatePresence>{is("lti") && <LtiLinkDialog courseId={courseId} courseLocale={course.locale || "en"} readOnly={readOnly} isOwner={role === "OWNER"} onClose={() => hide("lti")} />}</AnimatePresence>
      <AnimatePresence>{is("lms") && <LmsExportDialog course={course} readOnly={readOnly} onTracking={setTracking} onClose={() => hide("lms")} />}</AnimatePresence>
      <AnimatePresence>
        {is("themeMode") && !readOnly && (
          <CourseThemeMode
            doc={doc}
            course={course}
            theme={theme}
            kits={kits}
            undo={undo}
            lessonId={lessonId}
            set={setCourse}
            setBlockDefaults={setDefaults}
            onClose={() => hide("themeMode")}
            onError={onError}
            canManageKits={role !== "VIEWER"}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{is("preview") && <PreviewOverlay course={course} lessonId={lessonId} onClose={() => hide("preview")} />}</AnimatePresence>
    </>
  );
}
