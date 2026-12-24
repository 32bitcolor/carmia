"use client";

/** The side panel column (a sheet over the canvas on narrow windows) and which panel shows in it. */
import type { ThemeTokens } from "@carmia/design";
import type { Block, BlockDefaults, Course } from "@carmia/schema";
import type { ReactNode } from "react";
import type { ImageUpdateView } from "@/app/image-review-actions";
import type { ThreadComment } from "../../review/Thread";
import type { FormOps } from "../SchemaForm";
import type { Dialogs, SidePanels } from "./use-workspace-panels";
import { later } from "../../later";

const CommentsPanel = later(() => import("../../review/CommentsPanel").then((m) => m.CommentsPanel));
const CheckPanel = later(() => import("../CheckPanel").then((m) => m.CheckPanel));
const DesignPanel = later(() => import("../DesignPanel").then((m) => m.DesignPanel));
const ImageReviewPanel = later(() => import("../ImageReviewPanel").then((m) => m.ImageReviewPanel));
const Inspector = later(() => import("../Inspector").then((m) => m.Inspector));

/**
 * Which side panel shows. One at a time: Images, then Comments or Check, then Design, then the block's
 * Settings. Design and Settings never show to viewers.
 */
export function visiblePanels(p: SidePanels, o: { hasImageReview: boolean; hasSelection: boolean; readOnly: boolean }) {
  const { checkOpen, commentsOpen } = p;
  const showImages = p.imagesOpen && o.hasImageReview && !commentsOpen && !checkOpen;
  const showDesign = !showImages && p.designOpen && !commentsOpen && !checkOpen && !o.readOnly;
  const showInspector = !showImages && !showDesign && !commentsOpen && !checkOpen && p.inspector && o.hasSelection && !o.readOnly;
  const any = showInspector || commentsOpen || checkOpen || showDesign || showImages;
  return { showImages, showDesign, showInspector, any };
}
type VisiblePanels = ReturnType<typeof visiblePanels>;

export function SidePanelsHost({
  wide,
  visible,
  panels,
  dialogs,
  courseId,
  course,
  theme,
  readOnly,
  imageReview,
  onImagesChanged,
  comments,
  reloadComments,
  commentTarget,
  setCommentTarget,
  selected,
  ops,
  setCourse,
  setDefaults,
  themePicker,
  showIssue,
  showComment,
  deckSlideView = false,
}: {
  wide: boolean;
  visible: VisiblePanels;
  panels: SidePanels;
  dialogs: Dialogs;
  courseId: string;
  course: Course;
  theme: ThemeTokens;
  readOnly: boolean;
  imageReview: { canReview: boolean; updates: ImageUpdateView[] } | null;
  onImagesChanged: () => void;
  comments: ThreadComment[];
  reloadComments: () => Promise<void>;
  commentTarget: string | null;
  setCommentTarget: (id: string | null) => void;
  selected: Block | null;
  ops: FormOps | null;
  setCourse: (patch: Record<string, unknown>) => void;
  setDefaults: (defaults: BlockDefaults, applyTo?: string[]) => void;
  themePicker: ReactNode;
  showIssue: (lessonId?: string, blockId?: string) => void;
  showComment: (c: ThreadComment) => void;
  /** A Training Deck in slide view: the slide's notes are edited in the panel under the slide. */
  deckSlideView?: boolean;
}) {
  if (!visible.any) return null;
  return (
    <div className={wide ? "grid min-h-0 grid-cols-1" : "fixed bottom-0 right-0 top-14 z-40 grid w-[min(380px,100vw)] grid-cols-1 shadow-2xl"}>
      {visible.showImages && <ImageReviewPanel courseId={courseId} updates={imageReview!.updates} canReview={imageReview!.canReview} onChanged={onImagesChanged} onClose={() => panels.setImagesOpen(false)} />}
      {panels.checkOpen && !panels.commentsOpen && <CheckPanel course={course} onClose={() => panels.setCheckOpen(false)} onGo={showIssue} onAltText={() => dialogs.show("altText")} />}
      {panels.commentsOpen && (
        <CommentsPanel
          courseId={courseId}
          course={course}
          comments={comments}
          reload={reloadComments}
          target={commentTarget}
          onTarget={setCommentTarget}
          readOnly={readOnly}
          onClose={() => (panels.setCommentsOpen(false), setCommentTarget(null))}
          onShow={showComment}
        />
      )}
      {visible.showDesign && <DesignPanel onThemeMode={() => dialogs.show("themeMode")} course={course} theme={theme} set={setCourse} setBlockDefaults={setDefaults} onClose={() => panels.setDesignOpen(false)} onPreview={() => dialogs.show("preview")} themePicker={themePicker} />}
      {visible.showInspector && <Inspector key={selected!.id} courseId={courseId} stepped={course.navigation.blocks === "step" || course.format === "deck"} deck={course.format === "deck" ? (deckSlideView ? "slides" : "stacked") : undefined} block={selected!} theme={theme} ops={ops!} onClose={() => panels.setInspector(false)} lessons={course.lessons.map((l) => ({ id: l.id, title: l.title }))} banks={course.banks.map((b) => ({ id: b.id, title: b.title }))} onOpenScenario={() => dialogs.show("scenarioMap")} onOpenCanvas={() => dialogs.show("canvasEditor")} />}
    </div>
  );
}
