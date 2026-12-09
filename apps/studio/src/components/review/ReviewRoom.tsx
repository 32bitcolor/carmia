"use client";

import type { Course } from "@courseforge/schema";
import { MessageSquarePlus, MessagesSquare, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/AuthCard";
import { Thread, type ThreadComment } from "./Thread";

/** Name (and password) before reviewing. */
export function ReviewGate({ token, title, courseTitle, needsPassword }: { token: string; title: string; courseTitle: string; needsPassword: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <form
        className="card w-full max-w-sm space-y-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const f = new FormData(e.currentTarget);
          const r = await fetch(`/api/review/${token}/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(f)) });
          const d = await r.json();
          setBusy(false);
          if (!r.ok) return setError(d.error ?? "Something went wrong.");
          router.refresh();
        }}
      >
        <Logo />
        <div>
          <h1 className="text-lg font-bold">{title}</h1>
          <p className="mt-0.5 text-sm text-ink-2">You’ve been invited to review “{courseTitle}”. Your comments go straight to the course team.</p>
        </div>
        <div>
          <label className="label" htmlFor="r-name">
            Your name
          </label>
          <input id="r-name" name="name" required autoFocus className="field" autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="r-email">
            Email <span className="font-normal text-ink-3">(optional)</span>
          </label>
          <input id="r-email" name="email" type="email" className="field" autoComplete="email" />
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
export function ReviewRoom({ token, title, course, reviewer, commentsOff = false }: { token: string; title: string; course: Course; reviewer: string; commentsOff?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [target, setTarget] = useState<{ blockId: string; lessonId?: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [scope, setScope] = useState<"lesson" | "all">("lesson");
  const box = useRef<HTMLTextAreaElement>(null);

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
      if (e.data?.type === "cf:comment" && !commentsOff) {
        setTarget({ blockId: e.data.blockId, lessonId: e.data.lessonId });
        setTimeout(() => box.current?.focus(), 50);
      }
    };
    window.addEventListener("message", on);
    setListening(true);
    return () => window.removeEventListener("message", on);
  }, [commentsOff]);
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

  const post = async (body: string, parentId?: string) => {
    setError("");
    const r = await fetch(`/api/review/${token}/comments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body, parentId, ...(parentId ? {} : { blockId: target?.blockId, lessonId: target?.lessonId ?? lessonId ?? undefined }) }),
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
    }
  };

  return (
    <div className="grid h-screen grid-rows-[52px_1fr] bg-canvas">
      <header className="flex items-center gap-3 border-b border-line bg-white px-4">
        <Logo />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{title}</p>
        </div>
        <p className="ml-auto text-[12.5px] text-ink-3">
          Commenting as <strong className="text-ink-2">{reviewer}</strong>
        </p>
      </header>
      <div className="grid min-h-0 grid-cols-[1fr_380px]">
        <div className="min-h-0 p-3">{listening && <iframe ref={frame} src="/demo/index.html?embed=1&comments=1" title="Course" className="h-full w-full rounded-xl bg-white shadow-sm ring-1 ring-black/5" />}</div>
        <aside className="flex min-h-0 flex-col border-l border-line bg-white" aria-label="Comments">
          <div className="border-b border-line p-3">
            {commentsOff ? (
              <p className="text-[13px] text-ink-2">Comments are turned off for this review. You can still read the course and the conversation.</p>
            ) : target ? (
              <form
                className="space-y-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await post(draft);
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
                <label htmlFor="r-draft" className="sr-only">
                  Your comment
                </label>
                <textarea id="r-draft" ref={box} rows={3} className="field h-auto resize-y py-2 text-[13.5px]" placeholder="What should change, and why?" value={draft} onChange={(e) => setDraft(e.target.value)} />
                {error && (
                  <p role="alert" className="text-[12.5px] text-red-700">
                    {error}
                  </p>
                )}
                <div className="flex justify-end">
                  <button className="btn-primary h-8" disabled={!draft.trim()}>
                    Post comment
                  </button>
                </div>
              </form>
            ) : (
              <p className="flex items-center gap-2 text-[13px] text-ink-2">
                <MessageSquarePlus size={16} className="text-ink-3" /> Hover a block in the course and click its comment pin.
              </p>
            )}
          </div>
          <div className="flex items-center justify-between px-3 pt-3">
            <h2 className="flex items-center gap-1.5 text-[13px] font-bold">
              <MessagesSquare size={15} /> Comments
            </h2>
            <div role="radiogroup" aria-label="Show comments" className="inline-flex rounded-lg bg-canvas p-0.5 text-[12px]">
              {(["lesson", "all"] as const).map((s) => (
                <button key={s} role="radio" aria-checked={scope === s} onClick={() => setScope(s)} className={`h-7 rounded-md px-2.5 font-semibold ${scope === s ? "bg-white shadow-sm" : "text-ink-3"}`}>
                  {s === "lesson" ? "This lesson" : "All"}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {shown.length === 0 && <p className="py-8 text-center text-[13px] text-ink-3">No comments here yet.</p>}
            {shown.map((c) => (
              <Thread key={c.id} c={c} active={c.blockId === target?.blockId} onShow={c.blockId ? () => show(c) : undefined} onReply={commentsOff ? undefined : (b) => post(b, c.id)} />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
