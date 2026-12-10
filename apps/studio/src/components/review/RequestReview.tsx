"use client";

import { Check, Copy, Loader2, Send, X } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { cancelReviewRequestAction, requestReviewAction, reviewRequestsAction } from "@/app/courses/review-actions";

type Req = { id: string; email: string; dueAt: Date | null; emailedAt: Date | null; openedAt: Date | null; doneAt: Date | null; comments: number; status: "invited" | "opened" | "done" | "overdue"; url: string };

const STATUS: Record<Req["status"], { label: string; cls: string }> = {
  invited: { label: "Invited", cls: "bg-canvas text-ink-2" },
  opened: { label: "Reviewing", cls: "bg-sky-100 text-sky-900" },
  done: { label: "Done", cls: "bg-emerald-100 text-emerald-900" },
  overdue: { label: "Overdue", cls: "bg-amber-100 text-amber-950" },
};
const day = (d: Date | string) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

/** Review 360's "Request review" for one link: invite people by email with a message and due date, and follow who's done. */
export function RequestReview({ linkId, onClose }: { linkId: string; onClose: () => void }) {
  const id = useId();
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await reviewRequestsAction(linkId);
    if (r.ok) setReqs((r.data ?? []) as Req[]);
    else setNote({ text: r.error, error: true });
  }, [linkId]);
  useEffect(() => void load(), [load]);
  const copy = async (r: Req) => {
    await navigator.clipboard.writeText(r.url).catch(() => {});
    setCopied(r.id);
    setTimeout(() => setCopied(null), 1600);
  };

  return (
    <section aria-labelledby={`${id}-h`} className="mt-3 space-y-3 rounded-lg border border-line bg-canvas/50 p-3">
      <div className="flex items-center justify-between">
        <h4 id={`${id}-h`} className="text-[13px] font-bold">
          Request review
        </h4>
        <button type="button" className="btn-ghost h-7 px-1.5" aria-label="Close request review" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          setBusy(true);
          setNote(null);
          const r = await requestReviewAction(linkId, { emails: String(f.get("emails") ?? ""), message: String(f.get("message") ?? ""), due: String(f.get("due") ?? "") || undefined });
          setBusy(false);
          if (!r.ok) return setNote({ text: r.error, error: true });
          const d = r.data!;
          const failed = d.invites.filter((i) => d.emailConfigured && !i.emailed);
          setNote({
            text: !d.emailConfigured
              ? `Invited ${d.invites.length}. This server can't send email, so copy each person's invite link below and send it yourself.`
              : failed.length
                ? `Emailed ${d.invites.length - failed.length} of ${d.invites.length}. Couldn't email ${failed.map((i) => i.email).join(", ")}: copy their invite link below.`
                : `Emailed ${d.invites.length} ${d.invites.length === 1 ? "person" : "people"}.`,
            error: failed.length > 0,
          });
          form.reset();
          await load();
        }}
      >
        <div>
          <label className="label" htmlFor={`${id}-emails`}>
            Reviewers’ emails
          </label>
          <textarea id={`${id}-emails`} name="emails" required rows={2} className="field h-auto py-1.5 text-[13px]" placeholder="sam@example.com, ana@example.com" aria-describedby={`${id}-emails-hint`} />
          <p id={`${id}-emails-hint`} className="mt-0.5 text-[11.5px] text-ink-3">
            Separate with commas or new lines. Each person gets their own invite link; no account needed.
          </p>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-msg`}>
            Message <span className="font-normal text-ink-3">(optional)</span>
          </label>
          <textarea id={`${id}-msg`} name="message" rows={2} maxLength={2000} className="field h-auto py-1.5 text-[13px]" placeholder="What should they look at?" />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <label className="label" htmlFor={`${id}-due`}>
              Due date <span className="font-normal text-ink-3">(optional)</span>
            </label>
            <input id={`${id}-due`} name="due" type="date" className="field h-9 w-auto" min={new Date().toISOString().slice(0, 10)} />
          </div>
          <button className="btn-primary h-9" disabled={busy}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send requests
          </button>
        </div>
      </form>
      {note && (
        <p role={note.error ? "alert" : "status"} className={`rounded-md px-2.5 py-1.5 text-[12.5px] ${note.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-900"}`}>
          {note.text}
        </p>
      )}
      {reqs && reqs.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line bg-white" aria-label="People asked to review">
          {reqs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-2.5 py-2 text-[12.5px]">
              <span className="min-w-0 flex-1 truncate font-semibold">{r.email}</span>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
              <span className="text-ink-3">
                {r.comments} comment{r.comments === 1 ? "" : "s"}
                {r.dueAt && ` · due ${day(r.dueAt)}`}
                {!r.emailedAt && " · not emailed"}
              </span>
              <button type="button" className="btn-ghost h-7 px-1.5 text-[12px]" onClick={() => copy(r)} aria-label={`Copy ${r.email}’s invite link`}>
                {copied === r.id ? <Check size={13} /> : <Copy size={13} />}
              </button>
              <button
                type="button"
                className="btn-ghost h-7 px-1.5 text-[12px] text-red-700"
                aria-label={`Withdraw ${r.email}’s invite`}
                onClick={async () => {
                  const x = await cancelReviewRequestAction(r.id);
                  if (!x.ok) setNote({ text: x.error, error: true });
                  await load();
                }}
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
