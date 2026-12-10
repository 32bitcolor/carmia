"use client";

import { Check, Copy, ExternalLink, Link2, Loader2, RefreshCw, Send, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { RequestReview } from "./RequestReview";
import { createReviewLinkAction, refreshReviewLinkAction, reviewCommentsAction, reviewLinksAction, revokeReviewLinkAction } from "@/app/courses/review-actions";

type Link = { id: string; title: string; url: string; hasPassword: boolean; expiresAt: Date | null; revoked: boolean; commentsOff: boolean; version: number; updatedAt: Date; comments: number; tavoro: { state: "card"; key: string | null; title: string; url: string } | { state: "waiting" } | null };

/** Share a snapshot of the course with reviewers (no account needed), and manage existing links. */
export function ReviewDialog({ courseId, courseTitle, onClose }: { courseId: string; courseTitle: string; onClose: () => void }) {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await reviewLinksAction(courseId);
    if (r.ok) setLinks(r.data as Link[]);
    else setError(r.error);
  }, [courseId]);
  useEffect(() => {
    void load();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [load, onClose]);
  const copy = async (l: Link) => {
    await navigator.clipboard.writeText(l.url).catch(() => {});
    setCopied(l.id);
    setTimeout(() => setCopied(null), 1600);
  };
  const run = async (id: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(id);
    setError("");
    const r = await fn();
    setBusy(null);
    if (!r.ok) setError(r.error ?? "Something went wrong.");
    await load();
  };

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="rv-title" initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 8, scale: 0.98 }} transition={{ type: "spring", stiffness: 420, damping: 34 }} className="max-h-[90vh] w-[min(640px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="rv-title" className="text-[15px] font-semibold">
            Share for review
          </h2>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="space-y-5 p-5">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await run("new", () => createReviewLinkAction(courseId, { title: String(f.get("title") || ""), password: String(f.get("password") || "") || undefined, expiresDays: Number(f.get("expires")) || undefined }));
              e.currentTarget?.reset();
            }}
          >
            <p className="text-[13px] text-ink-2">Reviewers open a snapshot of the course, pin comments to blocks, and reply to each other. No account needed. Their comments appear in the editor.</p>
            <div className="grid gap-3 sm:grid-cols-[1fr_150px_130px]">
              <div>
                <label className="label" htmlFor="rv-name">
                  Name
                </label>
                <input id="rv-name" name="title" className="field h-9" placeholder={`Review of ${courseTitle}`} />
              </div>
              <div>
                <label className="label" htmlFor="rv-pass">
                  Password <span className="font-normal text-ink-3">(optional)</span>
                </label>
                <input id="rv-pass" name="password" type="password" className="field h-9" autoComplete="new-password" />
              </div>
              <div>
                <label className="label" htmlFor="rv-exp">
                  Expires
                </label>
                <select id="rv-exp" name="expires" className="field h-9">
                  <option value="">Never</option>
                  <option value="7">In 7 days</option>
                  <option value="30">In 30 days</option>
                  <option value="90">In 90 days</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button className="btn-primary h-9" disabled={busy === "new"}>
                {busy === "new" ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} Create review link
              </button>
            </div>
          </form>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <div>
            <h3 className="mb-2 text-[13px] font-bold">Review links</h3>
            {!links ? (
              <p className="text-[13px] text-ink-3">Loading…</p>
            ) : links.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-[13px] text-ink-3">No review links yet.</p>
            ) : (
              <ul className="space-y-2">
                {links.map((l) => (
                  <li key={l.id} className={`rounded-xl border border-line p-3 ${l.revoked ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold">{l.title}</p>
                        <p className="text-[12px] text-ink-3">
                          {l.comments} comment{l.comments === 1 ? "" : "s"} · version {l.version}, published {new Date(l.updatedAt).toLocaleString()}
                          {l.hasPassword && " · password"}
                          {l.commentsOff && " · comments off"}
                          {l.revoked ? " · turned off" : l.expiresAt ? ` · expires ${new Date(l.expiresAt).toLocaleDateString()}` : ""}
                        </p>
                        {l.tavoro?.state === "card" && (
                          <p className="mt-0.5 text-[12px] text-ink-3">
                            Tavoro card:{" "}
                            <a href={l.tavoro.url} target="_blank" rel="noopener" className="font-semibold text-ink-2 underline underline-offset-2">
                              {l.tavoro.key ?? l.tavoro.title}
                            </a>
                            . Each comment is a subtask there.
                          </p>
                        )}
                        {l.tavoro?.state === "waiting" && <p className="mt-0.5 text-[12px] text-ink-3">No Tavoro card yet: link this course to a card in Tavoro and one is made for this review.</p>}
                      </div>
                      {!l.revoked && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button className="btn-ghost h-8 border border-line px-2 text-[12.5px]" onClick={() => copy(l)}>
                            {copied === l.id ? <Check size={14} /> : <Copy size={14} />} {copied === l.id ? "Copied" : "Copy link"}
                          </button>
                          <a className="btn-ghost h-8 px-2" href={l.url} target="_blank" rel="noopener" aria-label={`Open ${l.title}`}>
                            <ExternalLink size={14} />
                          </a>
                        </div>
                      )}
                    </div>
                    {!l.revoked && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        <button className="btn-ghost h-7 px-2 text-[12px]" disabled={busy === l.id} onClick={() => run(l.id, () => refreshReviewLinkAction(l.id))}>
                          <RefreshCw size={13} /> Publish latest changes as version {l.version + 1}
                        </button>
                        <button className="btn-ghost h-7 px-2 text-[12px]" aria-expanded={asking === l.id} onClick={() => setAsking(asking === l.id ? null : l.id)}>
                          <Send size={13} /> Request review
                        </button>
                        <button className="btn-ghost h-7 px-2 text-[12px]" disabled={busy === l.id} onClick={() => run(l.id, () => reviewCommentsAction(l.id, l.commentsOff))}>
                          {l.commentsOff ? "Turn comments on" : "Turn comments off"}
                        </button>
                        <button className="btn-ghost h-7 px-2 text-[12px] text-red-700" onClick={() => confirm("Turn off this link? Reviewers won't be able to open it.") && run(l.id, () => revokeReviewLinkAction(l.id))}>
                          Turn off
                        </button>
                      </div>
                    )}
                    {asking === l.id && !l.revoked && <RequestReview linkId={l.id} onClose={() => setAsking(null)} />}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
