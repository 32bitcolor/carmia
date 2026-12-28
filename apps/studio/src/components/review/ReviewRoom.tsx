"use client";
import { shortDate, useHydrated } from "@/lib/use-hydrated";

import type { Course } from "@carmia/schema";
import { CheckCircle2, MessageSquarePlus, MessagesSquare, WandSparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/AuthCard";
import { Thread, type ThreadComment } from "./Thread";
import { blockTexts } from "@/lib/text-suggestions";

/** Name (and password) before reviewing. */
const dueLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export function ReviewGate({ token, title, courseTitle, needsPassword, invite, endpoint, team = "course team" }: { token: string; title: string; courseTitle: string; needsPassword: boolean; invite?: { token: string; email: string; message: string | null; dueAt: string | null }; /** Where the session is started (file reviews have their own). */ endpoint?: string; team?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <form
        className="card w-full max-w-sm space-y-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const f = new FormData(e.currentTarget);
          const r = await fetch(endpoint ?? `/api/review/${token}/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...Object.fromEntries(f), ...(invite && { invite: invite.token, email: invite.email }) }) });
          const d = await r.json();
          setBusy(false);
          if (!r.ok) return setError(d.error ?? "Something went wrong.");
          router.refresh();
        }}
      >
        <Logo />
        <div>
          <h1 className="text-lg font-bold">{title}</h1>
          <p className="mt-0.5 text-sm text-ink-2">You’ve been invited to review “{courseTitle}”. Your comments go straight to the {team}.</p>
          {invite?.dueAt && <p className="mt-2 text-sm font-semibold text-ink">Please review it by {dueLabel(invite.dueAt)}.</p>}
          {invite?.message && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-canvas px-3 py-2 text-sm text-ink-2">{invite.message}</p>}
        </div>
        <div>
          <label className="label" htmlFor="r-name">
            Your name
          </label>
          <input id="r-name" name="name" required autoFocus className="field" autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="r-email">
            Email {!invite && <span className="font-normal text-ink-3">(optional)</span>}
          </label>
          {invite ? <input id="r-email" type="email" className="field" value={invite.email} readOnly aria-readonly="true" /> : <input id="r-email" name="email" type="email" className="field" autoComplete="email" />}
        </div>
        {needsPassword && (
          <div>
            <label className="label" htmlFor="r-pass">
              Password
            </label>
            <input id="r-pass" name="password" type="password" required className="field" />
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? "Opening…" : "Start reviewing"}
        </button>
      </form>
    </main>
  );
}

/** The course in the real player, with comment pins, beside the conversation. */
export function ReviewRoom({ token, title, course, reviewer, commentsOff = false, version = 1, currentVersion = 1, versions = [], done: done0 = false, dueAt = null }: {
  token: string;
  title: string;
  course: Course;
  reviewer: string;
  commentsOff?: boolean;
  /** The version on screen, the newest one, and every published version (newest first). */
  version?: number;
  currentVersion?: number;
  versions?: { number: number; createdAt: string }[];
  /** Set when they came from an emailed invite: whether they've said they're done, and the due date. */
  /** This reviewer already said they're done with this version. */
  done?: boolean;
  /** From an emailed invite: when the team asked for the review by. */
  dueAt?: string | null;
}) {
  const hydrated = useHydrated();
  const router = useRouter();
  const older = version < currentVersion;
  const readOnly = commentsOff || older;
  const [done, setDone] = useState(done0);
  const [doneError, setDoneError] = useState("");
  const toggleDone = async () => {
    setDoneError("");
    const r = await fetch(`/api/review/${token}/done`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: !done }) });
    if (r.ok) setDone(!done);
    else setDoneError((await r.json().catch(() => ({}))).error ?? "Something went wrong.");
  };
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [target, setTarget] = useState<{ blockId: string; lessonId?: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [scope, setScope] = useState<"lesson" | "all">("lesson");
  // Below 1024px the comments live in a bottom sheet over the course; a block's pin opens it.
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);
  const box = useRef<HTMLTextAreaElement>(null);
  // Suggest new wording for one of the block's texts (applied by the team with a click).
  const [suggesting, setSuggesting] = useState(false);
  const [unit, setUnit] = useState("");
  const [proposal, setProposal] = useState("");
  const texts = useMemo(() => (target ? blockTexts(course, target.blockId) : []), [course, target]);
  const editable = texts.filter((t) => t.editable !== null);
  const chosen = texts.find((t) => t.unit === unit);
  useEffect(() => {
    setSuggesting(false);
    const first = target ? blockTexts(course, target.blockId).find((t) => t.editable !== null) : undefined;
    setUnit(first?.unit ?? "");
    setProposal(first?.editable ?? "");
  }, [target, course]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/review/${token}/comments`);
    if (r.ok) setComments((await r.json()).comments);
  }, [token]);
  useEffect(() => {
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const context = useMemo(() => {
    if (!target) return "";
    for (const l of course.lessons)
      for (const b of l.blocks)
        if (b.id === target.blockId) {
          const c = b.content as Record<string, unknown>;
          return `${b.type}: ${String(c.heading ?? c.title ?? c.question ?? c.text ?? c.body ?? c.caption ?? "").replace(/<[^>]+>/g, " ").trim().slice(0, 90)}`;
        }
    return "";
  }, [target, course]);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== location.origin) return;
      if (e.data?.type === "cf:ready") setReady(true);
      if (e.data?.type === "cf:route") setLessonId(e.data.lessonId);
      if (e.data?.type === "cf:comment" && !readOnly) {
        setTarget({ blockId: e.data.blockId, lessonId: e.data.lessonId });
        setSheet(true);
        // The click was inside the course's frame: Firefox leaves the keyboard there unless this window takes it back
        // first, and what the reviewer types goes nowhere. Not if they've already moved on to something in the panel.
        setTimeout(() => {
          const at = document.activeElement;
          if (at && at !== document.body && at.tagName !== "IFRAME") return;
          window.focus();
          box.current?.focus();
        }, 50);
      }
    };
    window.addEventListener("message", on);
    setListening(true);
    return () => window.removeEventListener("message", on);
  }, [readOnly]);
  // Feed the player the course, then keep its pins in sync with the comments.
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: "cf:course", course }, location.origin);
  }, [ready, course]);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of comments) if (c.blockId && c.status !== "RESOLVED") m[c.blockId] = (m[c.blockId] ?? 0) + 1;
    return m;
  }, [comments]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: "cf:comments", counts, active: target?.blockId }, location.origin);
  }, [ready, counts, target]);

  const post = async (body: string, parentId?: string, suggest?: { unit: string; text: string }) => {
    setError("");
    const r = await fetch(`/api/review/${token}/comments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body, parentId, ...(parentId ? {} : { blockId: target?.blockId, lessonId: target?.lessonId ?? lessonId ?? undefined }), ...(suggest && { suggest }) }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "Couldn't post.");
    await load();
  };
  const shown = comments.filter((c) => scope === "all" || !lessonId || c.lessonId === lessonId || (!c.lessonId && !lessonId));
  const show = (c: ThreadComment) => {
    if (c.blockId) {
      setTarget({ blockId: c.blockId, lessonId: c.lessonId ?? undefined });
      frame.current?.contentWindow?.postMessage({ type: "cf:focus", blockId: c.blockId }, location.origin);
      setSheet(false); // on narrow screens, get the sheet out of the way of the block
    }
  };

  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-canvas">
      <header className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-panel px-4 py-2">
        <Logo />
        <div className="min-w-0 flex-1 basis-32 lg:flex-none">
          <p className="truncate text-sm font-semibold">{title}</p>
        </div>
        {versions.length > 1 && (
          <>
            <label htmlFor="r-version" className="sr-only">
              Version
            </label>
            <select id="r-version" className="field h-8 w-auto py-0 text-[12.5px]" value={version} onChange={(e) => router.push(Number(e.target.value) === currentVersion ? `/review/${token}` : `/review/${token}?v=${e.target.value}`)}>
              {versions.map((v) => (
                <option key={v.number} value={v.number}>
                  {v.number === currentVersion ? `Current version (${v.number})` : `Version ${v.number}`} · {shortDate(v.createdAt, hydrated)}
                </option>
              ))}
            </select>
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {dueAt && !done && <span className="hidden text-[12.5px] text-ink-3 sm:inline">Due {dueLabel(dueAt)}</span>}
          <p className="hidden text-[12.5px] text-ink-3 xl:block">
            Commenting as <strong className="text-ink-2">{reviewer}</strong>
          </p>
          {/* Narrow screens have this in the bar at the bottom. */}
          <div className="hidden items-center gap-2 lg:flex">
          {done ? (
            <>
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-emerald-800">
                <CheckCircle2 size={16} aria-hidden="true" /> Review complete
              </span>
              <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={toggleDone}>
                Reopen
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary h-8 px-3 text-[12.5px]" onClick={toggleDone} title="Tell the course team you've finished reviewing">
              <CheckCircle2 size={15} aria-hidden="true" /> Review complete
            </button>
          )}
          </div>
          <span role="status" className="sr-only">
            {done ? "Review marked complete. The course team has been told." : ""}
          </span>
          {doneError && (
            <span role="alert" className="text-[12px] text-red-700">
              {doneError}
            </span>
          )}
        </div>
      </header>
      <div className="grid min-h-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-h-0 p-0 sm:p-3">{listening && <iframe ref={frame} src="/demo/index.html?embed=1&comments=1" title="Course" className="h-full w-full bg-paper shadow-sm ring-1 ring-shade/5 sm:rounded-xl" />}</div>
        {sheet && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" aria-hidden="true" onClick={() => setSheet(false)} />}
        <aside
          className={`min-h-0 flex-col bg-panel lg:static lg:flex lg:max-h-none lg:rounded-none lg:border-t-0 lg:border-l lg:border-line lg:shadow-none ${sheet ? "fixed inset-x-0 bottom-0 z-40 flex max-h-[82dvh] rounded-t-2xl border-t border-line shadow-2xl" : "hidden"}`}
          aria-label="Comments"
        >
          <div className="flex items-center justify-between border-b border-line py-1.5 pr-1.5 pl-4 lg:hidden">
            <p className="text-[13px] text-ink-3">
              Commenting as <strong className="text-ink-2">{reviewer}</strong>
            </p>
            <button type="button" className="btn-ghost h-10 w-10 justify-center" aria-label="Close comments" onClick={() => setSheet(false)}>
              <X size={18} />
            </button>
          </div>
          <div className="border-b border-line p-3">
            {older ? (
              <p role="status" className="text-[13px] text-ink-2">
                You’re viewing version {version}, an earlier version. Comments are made on the current version.{" "}
                <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => router.push(`/review/${token}`)}>
                  Go to the current version
                </button>
              </p>
            ) : commentsOff ? (
              <p className="text-[13px] text-ink-2">Comments are turned off for this review. You can still read the course and the conversation.</p>
            ) : target ? (
              <form
                className="space-y-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await post(draft, undefined, suggesting && unit ? { unit, text: proposal } : undefined);
                    setDraft("");
                    setTarget(null);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Couldn't post.");
                  }
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[12px] text-ink-3">On {context || "this block"}</p>
                  <button type="button" className="btn-ghost h-7 px-1.5" aria-label="Cancel comment" onClick={() => setTarget(null)}>
                    <X size={14} />
                  </button>
                </div>
                {editable.length > 0 && (
                  <button type="button" className={`btn-ghost h-7 px-2 text-[12px] ${suggesting ? "bg-accent/10 text-accent" : ""}`} aria-pressed={suggesting} onClick={() => setSuggesting(!suggesting)}>
                    <WandSparkles size={13} aria-hidden /> Suggest new wording
                  </button>
                )}
                {suggesting && (
                  <div className="space-y-2 rounded-lg border border-line p-2">
                    {texts.length > 1 && (
                      <div>
                        <label htmlFor="r-unit" className="mb-1 block text-[12px] font-semibold text-ink-2">
                          Text
                        </label>
                        <select
                          id="r-unit"
                          className="field h-8 py-0 text-[12.5px]"
                          value={unit}
                          onChange={(e) => {
                            setUnit(e.target.value);
                            setProposal(texts.find((t) => t.unit === e.target.value)?.editable ?? "");
                          }}
                        >
                          {texts.map((t) => (
                            <option key={t.unit} value={t.unit} disabled={t.editable === null}>
                              {t.name}
                              {t.editable === null ? " (has formatting: describe the change instead)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label htmlFor="r-proposal" className="mb-1 block text-[12px] font-semibold text-ink-2">
                        Suggested text
                      </label>
                      <textarea id="r-proposal" rows={Math.min(8, Math.max(2, proposal.split("\n").length + 1))} className="field h-auto resize-y py-2 text-[13.5px]" value={proposal} onChange={(e) => setProposal(e.target.value)} aria-describedby={chosen?.kind === "rich" ? "r-proposal-hint" : undefined} />
                      {chosen?.kind === "rich" && (
                        <p id="r-proposal-hint" className="mt-1 text-[11.5px] text-ink-3">
                          One line for each paragraph or list item.
                        </p>
                      )}
                    </div>
                  </div>
                )}
                <label htmlFor="r-draft" className={suggesting ? "block text-[12px] font-semibold text-ink-2" : "sr-only"}>
                  {suggesting ? "Why (optional)" : "Your comment"}
                </label>
                <textarea id="r-draft" ref={box} rows={suggesting ? 2 : 3} className="field h-auto resize-y py-2 text-[13.5px]" placeholder={suggesting ? "" : "What should change, and why?"} value={draft} onChange={(e) => setDraft(e.target.value)} />
                {error && (
                  <p role="alert" className="text-[12.5px] text-red-700">
                    {error}
                  </p>
                )}
                <div className="flex justify-end">
                  <button className="btn-primary h-8" disabled={suggesting ? !proposal.trim() || proposal === chosen?.editable : !draft.trim()}>
                    {suggesting ? "Post suggestion" : "Post comment"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="flex items-center gap-2 text-[13px] text-ink-2">
                <MessageSquarePlus size={16} className="shrink-0 text-ink-3" /> Select the comment pin on any block in the course.
              </p>
            )}
          </div>
          <div className="flex items-center justify-between px-3 pt-3">
            <h2 className="flex items-center gap-1.5 text-[13px] font-bold">
              <MessagesSquare size={15} /> Comments
            </h2>
            <div role="radiogroup" aria-label="Show comments" className="inline-flex rounded-lg bg-canvas p-0.5 text-[12px]">
              {(["lesson", "all"] as const).map((s) => (
                <button key={s} role="radio" aria-checked={scope === s} onClick={() => setScope(s)} className={`h-7 rounded-md px-2.5 font-semibold ${scope === s ? "bg-raised shadow-sm" : "text-ink-3"}`}>
                  {s === "lesson" ? "This lesson" : "All"}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {shown.length === 0 && <p className="py-8 text-center text-[13px] text-ink-3">No comments here yet.</p>}
            {shown.map((c) => (
              <Thread key={c.id} c={c} active={c.blockId === target?.blockId} onShow={c.blockId ? () => show(c) : undefined} onReply={readOnly ? undefined : (b) => post(b, c.id)} />
            ))}
          </div>
        </aside>
      </div>
      {/* Phones and tablets: a bar of its own, so nothing sits on top of the course. */}
      <div className="flex items-center gap-2 border-t border-line bg-panel px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        <button type="button" className="btn-primary h-11 min-w-0 flex-1 justify-center px-3 text-[14px]" onClick={() => setSheet(true)} aria-haspopup="dialog" aria-expanded={sheet}>
          <MessagesSquare size={17} aria-hidden="true" /> Comments{comments.length > 0 && ` (${comments.length})`}
        </button>
        {done ? (
          <>
            <span className="inline-flex shrink-0 items-center gap-1 px-1 text-[13px] font-semibold text-emerald-800">
              <CheckCircle2 size={16} aria-hidden="true" /> Complete
            </span>
            <button type="button" className="btn-ghost h-11 shrink-0 border border-line px-3 text-[14px]" onClick={toggleDone}>
              Reopen
            </button>
          </>
        ) : (
          <button type="button" className="btn-ghost h-11 min-w-0 flex-1 justify-center border border-line px-3 text-[14px]" onClick={toggleDone}>
            <CheckCircle2 size={17} aria-hidden="true" /> Review complete
          </button>
        )}
      </div>
    </div>
  );
}
