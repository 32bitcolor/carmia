"use client";

import { FolderInput, FolderPlus, MoreHorizontal, Pencil, Share2, Star, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { toggleShortcutAction } from "@/app/library-actions";
import { DeleteFolderDialog, FolderShareDialog, MoveCourseDialog, NewFolderDialog, RenameFolderDialog } from "./FolderDialogs";
import { ShareCourseDialog } from "./ShareCourseDialog";

/** A small disclosure menu (buttons in a popover); Escape or a click outside closes it. */
function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[data-menu] button")?.focus();
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), button.current?.focus());
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => (window.removeEventListener("mousedown", onDown), window.removeEventListener("keydown", onKey));
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button ref={button} type="button" aria-label={label} aria-expanded={open} title={label} onClick={() => setOpen((o) => !o)} className="grid size-8 place-items-center rounded-lg bg-white/90 text-ink-2 shadow-sm ring-1 ring-black/10 backdrop-blur transition hover:bg-white hover:text-ink">
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div data-menu className="absolute right-0 top-9 z-30 w-52 rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.3)]">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
const item = "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 transition hover:bg-black/[0.04] hover:text-ink disabled:opacity-50";

/** The star on a course or folder: adds it to (or removes it from) your shortcuts. */
export function ShortcutButton({ courseId, folderId, on: initial, label, overlay = false }: { courseId?: string; folderId?: string; on: boolean; label: string; overlay?: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  useEffect(() => setOn(initial), [initial]);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${label} from shortcuts` : `Add ${label} to shortcuts`}
      title={on ? "Remove from shortcuts" : "Add to shortcuts"}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await toggleShortcutAction({ courseId, folderId });
          if (r.ok) (setOn(r.data!.on), router.refresh());
        })
      }
      className={`grid size-8 place-items-center rounded-lg transition ${overlay ? "bg-white/90 shadow-sm ring-1 ring-black/10 backdrop-blur hover:bg-white" : "hover:bg-black/[0.05]"} ${on ? "text-amber-500" : "text-ink-3 hover:text-ink"}`}
    >
      <Star size={15} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

/** The ⋯ menu on a course card: share, move, shortcut. */
export function CourseMenu({ course }: { course: { id: string; title: string; folderId: string | null; level: string; shortcut: boolean } }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"share" | "move" | null>(null);
  const manage = course.level === "manage";
  return (
    <>
      <Menu label={`Actions for ${course.title}`}>
        {(close) => (
          <>
            <button type="button" className={item} onClick={() => (close(), setDialog("share"))}>
              <Share2 size={15} /> {manage ? "Share…" : "Who has access"}
            </button>
            {manage && (
              <button type="button" className={item} onClick={() => (close(), setDialog("move"))}>
                <FolderInput size={15} /> Move to…
              </button>
            )}
            <button
              type="button"
              className={item}
              onClick={async () => {
                close();
                await toggleShortcutAction({ courseId: course.id });
                router.refresh();
              }}
            >
              <Star size={15} /> {course.shortcut ? "Remove from shortcuts" : "Add to shortcuts"}
            </button>
          </>
        )}
      </Menu>
      <AnimatePresence>
        {dialog === "share" && <ShareCourseDialog courseId={course.id} onClose={() => (setDialog(null), router.refresh())} />}
        {dialog === "move" && <MoveCourseDialog courseId={course.id} title={course.title} current={course.folderId} onClose={() => setDialog(null)} />}
      </AnimatePresence>
    </>
  );
}

/** "New folder" for My courses (private) and Team folders (team), or a subfolder of the folder being browsed. */
export function NewFolderButton({ kind, parentId, label }: { kind: "PRIVATE" | "TEAM"; parentId?: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13px]" onClick={() => setOpen(true)}>
        <FolderPlus size={15} /> {label}
      </button>
      <AnimatePresence>{open && <NewFolderDialog kind={kind} parentId={parentId} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

/** Actions for the folder being browsed. */
export function FolderToolbar({ folder }: { folder: { id: string; name: string; kind: "PRIVATE" | "TEAM"; level: string; shortcut: boolean } }) {
  const [dialog, setDialog] = useState<"share" | "rename" | "delete" | null>(null);
  const edit = folder.level === "edit" || folder.level === "manage";
  const manage = folder.level === "manage";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ShortcutButton folderId={folder.id} on={folder.shortcut} label={folder.name} />
      {edit && <NewFolderButton kind={folder.kind} parentId={folder.id} label="New subfolder" />}
      {folder.kind === "TEAM" && (
        <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13px]" onClick={() => setDialog("share")}>
          <Share2 size={15} /> {manage ? "Share" : "Members"}
        </button>
      )}
      {manage && (
        <>
          <button type="button" className="btn-ghost h-9 px-2.5 text-[13px]" onClick={() => setDialog("rename")}>
            <Pencil size={14} /> Rename
          </button>
          <button type="button" className="btn-ghost h-9 px-2.5 text-[13px] text-red-700 hover:bg-red-50" onClick={() => setDialog("delete")}>
            <Trash2 size={14} /> Delete
          </button>
        </>
      )}
      <AnimatePresence>
        {dialog === "share" && <FolderShareDialog id={folder.id} onClose={() => setDialog(null)} />}
        {dialog === "rename" && <RenameFolderDialog id={folder.id} current={folder.name} onClose={() => setDialog(null)} />}
        {dialog === "delete" && <DeleteFolderDialog id={folder.id} name={folder.name} onClose={() => setDialog(null)} />}
      </AnimatePresence>
    </div>
  );
}
