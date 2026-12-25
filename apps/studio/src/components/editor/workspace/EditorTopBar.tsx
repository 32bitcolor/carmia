"use client";

/** The editor's top bar: back, lesson drawer, course title, undo/redo, co-editors, save status, theme and the main tools. */
import type { Y } from "@carmia/collab";
import type { Course } from "@carmia/schema";
import { ArrowLeft, CircleHelp, Eye, FileStack, History, Image as ImageIcon, ListChecks, Lock, MessagesSquare, Paintbrush, Palette, PanelLeft, Presentation, Redo2, Replace, Share2, Undo2, Users } from "lucide-react";
import Link from "next/link";
import { ExportMenu, MoreMenu } from "../EditorMenus";
import { SyncBrand, type KitOption } from "../ThemePicker";
import type { Peer, Status } from "../use-course-doc";
import type { AssistantChanges } from "./use-assistant-changes";
import { UndoAssistant } from "./UndoAssistant";
import type { Dialogs, SidePanels } from "./use-workspace-panels";

export function EditorTopBar({
  courseId,
  course,
  doc,
  kits,
  readOnly,
  wide,
  status,
  peers,
  undo,
  stack,
  assistant,
  openComments,
  panels,
  dialogs,
  setTitle,
  onError,
}: {
  courseId: string;
  course: Course;
  doc: Y.Doc;
  kits: KitOption[];
  readOnly: boolean;
  wide: boolean;
  status: Status;
  peers: Peer[];
  undo: Y.UndoManager | null;
  stack: { undo: number; redo: number };
  /** What AI assistants changed that can be undone. */
  assistant: AssistantChanges;
  /** Unresolved comments (the Comments button's badge). */
  openComments: number;
  panels: SidePanels;
  dialogs: Dialogs;
  setTitle: (title: string) => void;
  onError: (e: unknown) => void;
}) {
  const { show } = dialogs;
  return (
    <header className="flex min-w-0 items-center gap-2 border-b border-line bg-white px-3 max-sm:gap-1 max-sm:px-1.5 xl:gap-3">
      <Link href="/" className="btn-ghost shrink-0 px-2" aria-label="All courses">
        <ArrowLeft size={17} />
      </Link>
      {!wide && (
        <button className="btn-ghost h-8 shrink-0 px-2" aria-expanded={panels.outlineOpen} aria-label={course.format === "microlearning" ? "Page and question banks" : "Lessons"} title="Lessons" onClick={() => panels.setOutlineOpen((o) => !o)}>
          <PanelLeft size={17} />
        </button>
      )}
      <input
        aria-label="Course title"
        className="min-w-[4.5rem] flex-1 truncate rounded-md bg-transparent px-2 py-1 text-[15px] font-semibold tracking-tight outline-none hover:bg-black/[0.04] focus:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        value={course.title}
        readOnly={readOnly}
        onChange={(e) => setTitle(e.target.value)}
      />
      {!readOnly && (
        <div className="flex shrink-0 items-center">
          <button className="btn-ghost h-8 px-2 max-sm:hidden" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!stack.undo} onClick={() => undo?.undo()}>
            <Undo2 size={16} />
          </button>
          <button className="btn-ghost h-8 px-2 max-sm:hidden" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!stack.redo} onClick={() => undo?.redo()}>
            <Redo2 size={16} />
          </button>
          <UndoAssistant assistant={assistant} />
        </div>
      )}
      <div role="group" className="flex shrink-0 items-center -space-x-1.5 max-sm:hidden" aria-label={`${peers.length} other editor${peers.length === 1 ? "" : "s"}`}>
        {peers.map((p) => (
          <span key={p.clientId} title={p.name} className="grid size-7 place-items-center rounded-full border-2 border-white text-[11px] font-bold text-white" style={{ background: p.color }}>
            {p.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </div>
      <SaveStatus status={status} />
      {!readOnly && (
        <button className="btn-ghost h-8 shrink-0 max-sm:hidden max-xl:px-2" aria-label="Theme" title="Theme: themes and brand kits, colors, fonts, cover and menu, with a live preview" onClick={() => show("themeMode")}>
          <Palette size={16} /> <span className="max-xl:hidden">Theme</span>
        </button>
      )}
      {!readOnly && <SyncBrand className="max-sm:hidden" doc={doc} theme={course.theme} kits={kits} onError={onError} />}
      {!readOnly && (
        <button className="btn-ghost h-8 shrink-0 max-md:hidden max-xl:px-2" aria-pressed={panels.designOpen} aria-label="Design" title="Design: cover page, navigation, lesson headers" onClick={panels.toggleDesign}>
          <Paintbrush size={16} /> <span className="max-xl:hidden">Design</span>
        </button>
      )}
      {course.format === "deck" && (
        // Present: the deck in its own tab, ready for full screen and the presenter view.
        <a className="btn-ghost h-8 shrink-0 max-md:hidden max-xl:px-2" href={`/demo/index.html?src=/api/courses/${courseId}/export&present=${courseId}#/slide/1`} target="_blank" rel="noopener" title="Present the deck in a new tab (full screen and presenter view are in its toolbar)">
          <Presentation size={15} /> <span className="max-xl:hidden">Present</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
      <button className="btn-primary h-8 shrink-0 max-xl:px-2.5" onClick={() => show("preview")} aria-label="Preview" title="Preview">
        <Eye size={15} /> <span className="max-xl:hidden">Preview</span>
      </button>
      {/* Main actions, labeled from 1280px (icons below). Occasional tools live in More; below 768px everything does. */}
      <div className="flex shrink-0 items-center max-md:hidden">
        <button className="btn-ghost max-xl:px-2" aria-pressed={panels.checkOpen} aria-label="Check" title="Check: accessibility and quality issues" onClick={panels.toggleCheck}>
          <ListChecks size={15} /> <span className="max-xl:hidden">Check</span>
        </button>
        <button className="btn-ghost relative max-xl:px-2" aria-pressed={panels.commentsOpen} title="Comments" onClick={panels.toggleComments}>
          {/* The name comes from the visible text (WCAG 2.5.3): "Comments 2 open". */}
          <MessagesSquare size={15} aria-hidden /> <span className="max-xl:sr-only">Comments</span>
          {openComments > 0 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[11px] font-bold text-amber-950">
              {openComments}
              <span className="sr-only"> open</span>
            </span>
          )}
        </button>
        <button className="btn-ghost max-[1400px]:px-2" onClick={() => show("people")} aria-label="Collaborate" title="Collaborate: people who can open and edit this course">
          <Users size={15} /> <span className="max-[1400px]:hidden">Collaborate</span>
        </button>
        {!readOnly && (
          <button className="btn-ghost max-[1400px]:px-2" onClick={() => show("review")} aria-label="Share for review" title="Share for review: a link for people without an account to comment">
            <Share2 size={15} /> <span className="max-[1400px]:hidden">Share for review</span>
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
          ...(!readOnly ? [{ label: "Theme", icon: <Palette size={15} />, onSelect: () => show("themeMode") }] : []),
          ...(!readOnly ? [{ label: "Theme and design", icon: <Paintbrush size={15} />, onSelect: panels.toggleDesign }] : []),
          { label: panels.checkOpen ? "Hide check" : "Check", icon: <ListChecks size={15} />, onSelect: panels.toggleCheck },
          { label: openComments > 0 ? `Comments (${openComments} open)` : "Comments", icon: <MessagesSquare size={15} />, onSelect: panels.toggleComments },
          { label: "Find and replace", icon: <Replace size={15} />, onSelect: () => show("find") },
          { label: "Alt text", icon: <ImageIcon size={15} />, onSelect: () => show("altText") },
          { label: "Snapshots", icon: <History size={15} />, onSelect: () => show("snapshots") },
          { label: "Source content", icon: <FileStack size={15} />, onSelect: () => show("sources") },
          { label: "Collaborate", icon: <Users size={15} />, onSelect: () => show("people") },
          ...(!readOnly ? [{ label: "Share for review", icon: <Share2 size={15} />, onSelect: () => show("review") }] : []),
          { label: "Help", icon: <CircleHelp size={15} />, href: "/help" },
        ]}
      />
      <ExportMenu courseId={courseId} onLms={() => show("lms")} onShareLink={() => show("shareLink")} onLti={() => show("lti")} onTranslate={() => show("translate")} />
      <MoreMenu
        className="max-md:hidden"
        items={[
          { label: "Find and replace", icon: <Replace size={15} />, onSelect: () => show("find") },
          { label: "Alt text", icon: <ImageIcon size={15} />, onSelect: () => show("altText") },
          { label: "Snapshots", icon: <History size={15} />, onSelect: () => show("snapshots") },
          { label: "Source content", icon: <FileStack size={15} />, onSelect: () => show("sources") },
          { label: "Help", icon: <CircleHelp size={15} />, href: "/help" },
        ]}
      />
      {readOnly && (
        <span className="flex shrink-0 items-center gap-1 text-xs text-ink-3" title="View only">
          <Lock size={12} /> <span className="max-lg:sr-only">View only</span>
        </span>
      )}
    </header>
  );
}

const STATUS_LABEL: Record<Status, string> = { connected: "Saved", connecting: "Connecting", disconnected: "Offline" };

/** The save dot (and, from 1024px, its word; screen readers always get the word). */
function SaveStatus({ status }: { status: Status }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-3" role="status" title={STATUS_LABEL[status]}>
      <span className={`size-2 rounded-full ${status === "connected" ? "bg-emerald-500" : status === "connecting" ? "bg-amber-400" : "bg-red-500"}`} />
      {/* Narrow windows keep the dot; the word stays for screen readers. */}
      <span className="max-lg:sr-only">{STATUS_LABEL[status]}</span>
    </span>
  );
}
