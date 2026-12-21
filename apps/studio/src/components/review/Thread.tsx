"use client";

import { Check, CheckCircle2, CornerDownRight, RotateCcw, WandSparkles } from "lucide-react";
import { useState } from "react";
import { timeAgo } from "@/lib/format";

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
  /** A reviewer's suggested wording for one of the block's texts (HTML for rich text). */
  suggestion?: { unit: string; from: string; to: string };
  appliedAt?: string | null;
}

const lines = (html: string) =>
  html
    .replace(/<\/(p|li|h[1-6]|blockquote)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

/** Current and suggested text, and (for the team) Apply. */
function Suggestion({ c, onApply }: { c: ThreadComment; onApply?: (force: boolean) => Promise<string | undefined> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = c.suggestion!;
  const apply = async (force: boolean) => {
    setBusy(true);
    setError((await onApply!(force).finally(() => setBusy(false))) ?? "");
  };
  return (
    <div className="mt-2 space-y-1.5 rounded-lg border border-line p-2 text-[13px]">
      <p className="flex items-center gap-1 text-[11.5px] font-semibold text-ink-3">
        <WandSparkles size={13} aria-hidden /> Suggested text
      </p>
      <p className="whitespace-pre-wrap text-ink-3">
        <span className="sr-only">Current: </span>
        <del>{lines(s.from)}</del>
      </p>
      <p className="whitespace-pre-wrap font-medium text-ink">
        <span className="sr-only">Suggested: </span>
        <ins className="no-underline">{lines(s.to)}</ins>
      </p>
      {c.appliedAt ? (
        <p className="flex items-center gap-1 text-[12px] font-semibold text-emerald-800">
          <Check size={13} aria-hidden /> Applied
        </p>
      ) : (
        onApply && (
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" className="btn-primary h-7 px-2.5 text-[12px]" disabled={busy} onClick={() => apply(false)}>
              {busy ? "Applying…" : "Apply suggestion"}
            </button>
            {/changed since/.test(error) && (
              <button type="button" className="btn-ghost h-7 border border-line px-2.5 text-[12px]" disabled={busy} onClick={() => apply(true)}>
                Apply anyway
              </button>
            )}
          </div>
        )
      )}
      {error && (
        <p role="alert" className="text-[12px] text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export const ago = (iso: string) => timeAgo(iso);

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
export function Thread({ c, onReply, onStatus, onShow, onApply, active }: { c: ThreadComment; onReply?: (body: string) => Promise<void>; onStatus?: (s: "OPEN" | "RESOLVED") => void; onShow?: () => void; /** Apply the suggested text; resolves to an error message, if any. */ onApply?: (force: boolean) => Promise<string | undefined>; active?: boolean }) {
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
      {c.suggestion && <Suggestion c={c} onApply={onApply} />}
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
