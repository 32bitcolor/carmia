"use client";

import { CheckCircle2, CornerDownRight, RotateCcw } from "lucide-react";
import { useState } from "react";

export interface ThreadComment {
  id: string;
  authorName: string;
  fromStudio: boolean;
  body: string;
  createdAt: string;
  lessonId?: string | null;
  blockId?: string | null;
  context?: string | null;
  status?: "OPEN" | "RESOLVED";
  link?: string | null;
  /** The review version it was made on. */
  version?: number | null;
  replies?: ThreadComment[];
}

export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
};

function Line({ c }: { c: ThreadComment }) {
  return (
    <div>
      <p className="flex items-baseline gap-1.5 text-[12.5px]">
        <span className="font-semibold text-ink">{c.authorName}</span>
        {c.fromStudio && <span className="rounded bg-accent/10 px-1 text-[10.5px] font-semibold text-[#2a3fb8]">Team</span>}
        <span className="text-ink-3">{ago(c.createdAt)}</span>
        {c.version ? <span className="text-[11px] text-ink-3">· version {c.version}</span> : null}
      </p>
      <p className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-2">{c.body}</p>
    </div>
  );
}

/** One comment thread: the comment, replies, a reply box, and (for the team) resolve/reopen. */
export function Thread({ c, onReply, onStatus, onShow, active }: { c: ThreadComment; onReply?: (body: string) => Promise<void>; onStatus?: (s: "OPEN" | "RESOLVED") => void; onShow?: () => void; active?: boolean }) {
  const [reply, setReply] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const resolved = c.status === "RESOLVED";
  return (
    <article className={`rounded-xl border bg-white p-3 transition ${active ? "border-amber-400 shadow-[0_0_0_3px_rgb(251_191_36/0.25)]" : "border-line"} ${resolved ? "bg-[#fafafb]" : ""}`}>
      {c.context && (
        <button type="button" onClick={onShow} disabled={!onShow} className="mb-2 block w-full truncate rounded-md bg-canvas px-2 py-1 text-left text-[11.5px] text-ink-3 enabled:hover:text-ink">
          {c.context}
        </button>
      )}
      <Line c={c} />
      {c.replies?.map((r) => (
        <div key={r.id} className="mt-2.5 border-l-2 border-line pl-2.5">
          <Line c={r} />
        </div>
      ))}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {!open && onReply && (
          <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => setOpen(true)}>
            <CornerDownRight size={13} /> Reply
          </button>
        )}
        {onStatus && (
          <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => onStatus(resolved ? "OPEN" : "RESOLVED")}>
            {resolved ? <RotateCcw size={13} /> : <CheckCircle2 size={13} />} {resolved ? "Reopen" : "Resolve"}
          </button>
        )}
        {resolved && <span className="text-[11.5px] font-semibold text-emerald-800">Resolved</span>}
      </div>
      {open && onReply && (
        <form
          className="mt-2 space-y-1.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reply.trim()) return;
            setBusy(true);
            await onReply(reply).finally(() => setBusy(false));
            setReply("");
            setOpen(false);
          }}
        >
          <label className="sr-only" htmlFor={`reply-${c.id}`}>
            Reply
          </label>
          <textarea id={`reply-${c.id}`} autoFocus rows={2} className="field h-auto resize-y py-1.5 text-[13px]" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" />
          <div className="flex justify-end gap-1">
            <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary h-7 px-2.5 text-[12px]" disabled={busy || !reply.trim()}>
              Reply
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
