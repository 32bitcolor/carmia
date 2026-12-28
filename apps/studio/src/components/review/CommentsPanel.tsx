"use client";

import type { Course } from "@carmia/schema";
import { Download, MessagesSquare, X } from "lucide-react";
import { useState } from "react";
import { applySuggestionAction, commentStatusAction, teamCommentAction } from "@/app/courses/review-actions";
import { Thread, type ThreadComment } from "./Thread";

/** The editor's comments sidebar: every thread on the course, with reply, resolve and "show me the block". */
export function CommentsPanel({ courseId, course, comments, reload, target, onTarget, onShow, onClose, readOnly }: {
  courseId: string;
  course: Course;
  comments: ThreadComment[];
  reload: () => Promise<void>;
  target: string | null;
  onTarget: (blockId: string | null) => void;
  onShow: (c: ThreadComment) => void;
  onClose: () => void;
  readOnly: boolean;
}) {
  const [filter, setFilter] = useState<"OPEN" | "RESOLVED">("OPEN");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const lessonTitle = (id?: string | null) => course.lessons.find((l) => l.id === id)?.title;
  const shown = comments.filter((c) => (c.status ?? "OPEN") === filter);
  const groups = new Map<string, ThreadComment[]>();
  for (const c of shown) {
    const k = lessonTitle(c.lessonId) ?? "General";
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError("");
    const r = await fn();
    if (!r.ok) setError(r.error ?? "Something went wrong.");
    await reload();
  };
  const targetLesson = course.lessons.find((l) => l.blocks.some((b) => b.id === target));
  return (
    <aside className="flex min-h-0 flex-col border-l border-line bg-panel" aria-label="Comments">
      <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
        <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold">
          <MessagesSquare size={15} /> Comments
        </h2>
        <div className="flex items-center gap-1">
          <div role="radiogroup" aria-label="Show" className="inline-flex rounded-lg bg-canvas p-0.5 text-[12px]">
            {(["OPEN", "RESOLVED"] as const).map((s) => (
              <button key={s} role="radio" aria-checked={filter === s} onClick={() => setFilter(s)} className={`h-7 rounded-md px-2.5 font-semibold ${filter === s ? "bg-raised shadow-sm" : "text-ink-3"}`}>
                {s === "OPEN" ? `Open (${comments.filter((c) => c.status !== "RESOLVED").length})` : "Resolved"}
              </button>
            ))}
          </div>
          <a className="btn-ghost h-8 px-2" href={`/api/courses/${courseId}/comments?format=csv`} download aria-label="Export comments (CSV)" title="Export comments (CSV)">
            <Download size={15} />
          </a>
          <button className="btn-ghost h-8 px-2" aria-label="Close comments" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>
      {target && !readOnly && (
        <form
          className="space-y-2 border-b border-line p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            await act(() => teamCommentAction(courseId, { body: draft, blockId: target, lessonId: targetLesson?.id }));
            setDraft("");
            onTarget(null);
          }}
        >
          <label htmlFor="team-draft" className="text-[12px] font-semibold text-ink-2">
            New comment on this block
          </label>
          <textarea id="team-draft" autoFocus rows={3} className="field h-auto resize-y py-2 text-[13.5px]" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex justify-end gap-1">
            <button type="button" className="btn-ghost h-8 text-[12.5px]" onClick={() => onTarget(null)}>
              Cancel
            </button>
            <button className="btn-primary h-8" disabled={!draft.trim()}>
              Comment
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mx-3 mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
          {error}
        </p>
      )}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {shown.length === 0 && <p className="py-10 text-center text-[13px] text-ink-3">{filter === "OPEN" ? "No open comments. Share the course for review to collect feedback." : "Nothing resolved yet."}</p>}
        {[...groups].map(([lesson, list]) => (
          <section key={lesson}>
            <h3 className="mb-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{lesson}</h3>
            <div className="space-y-2">
              {list.map((c) => (
                <Thread
                  key={c.id}
                  c={c}
                  active={!!target && c.blockId === target}
                  onShow={c.blockId ? () => onShow(c) : undefined}
                  onReply={(body) => act(() => teamCommentAction(courseId, { body, parentId: c.id }))}
                  onStatus={readOnly ? undefined : (s) => act(() => commentStatusAction(c.id, s))}
                  onApply={
                    readOnly
                      ? undefined
                      : async (force) => {
                          const r = await applySuggestionAction(c.id, force);
                          if (r.ok) await reload();
                          return r.ok ? undefined : r.error;
                        }
                  }
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </aside>
  );
}
