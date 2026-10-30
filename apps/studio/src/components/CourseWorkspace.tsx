"use client";

import { BlockRenderer, RuntimeProvider } from "@courseforge/blocks";
import { Y, addLesson, setCourseFields, tryReadCourse, updateLesson } from "@courseforge/collab";
import { PRESETS, resolveTheme, themeToCss } from "@courseforge/design";
import { MotionProvider } from "@courseforge/motion";
import type { Course } from "@courseforge/schema";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { ArrowLeft, Download, Lock, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Status = "connecting" | "connected" | "disconnected";
interface Peer {
  clientId: number;
  name: string;
  color: string;
}

const PEER_COLORS = ["#e5484d", "#f76b15", "#ffb224", "#30a46c", "#0090ff", "#8e4ec6", "#d6409f", "#12a594"];

/** One connection per course: Yjs doc + Hocuspocus provider + derived course JSON. */
function useCourseDoc(courseId: string, collabUrl: string, user: { id: string; name: string }) {
  const [doc] = useState(() => new Y.Doc());
  const [course, setCourse] = useState<Course | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [synced, setSynced] = useState(false);
  const [peers, setPeers] = useState<Peer[]>([]);

  useEffect(() => {
    const provider = new HocuspocusProvider({
      url: collabUrl,
      name: courseId,
      document: doc,
      token: async () => {
        const r = await fetch(`/api/courses/${courseId}/token`);
        if (!r.ok) throw new Error("token");
        return (await r.json()).token as string;
      },
      onStatus: ({ status }) => setStatus(status as Status),
      onSynced: ({ state }) => setSynced(state),
    });
    const color = PEER_COLORS[[...user.id].reduce((n, c) => n + c.charCodeAt(0), 0) % PEER_COLORS.length]!;
    provider.setAwarenessField("user", { name: user.name, color });
    const onAwareness = () => {
      const states = provider.awareness?.getStates() ?? new Map();
      setPeers(
        [...states.entries()]
          .filter(([id, s]) => id !== doc.clientID && s.user)
          .map(([clientId, s]) => ({ clientId, name: s.user.name, color: s.user.color })),
      );
    };
    provider.awareness?.on("change", onAwareness);
    const root = doc.getMap("course");
    const onChange = () => setCourse(tryReadCourse(doc));
    root.observeDeep(onChange);
    return () => {
      root.unobserveDeep(onChange);
      provider.awareness?.off("change", onAwareness);
      provider.destroy();
    };
  }, [doc, courseId, collabUrl, user.id, user.name]);

  return { doc, course, status, synced, peers };
}

export function CourseWorkspace({ courseId, collabUrl, user }: { courseId: string; collabUrl: string; user: { id: string; name: string; role: string } }) {
  const { doc, course, status, synced, peers } = useCourseDoc(courseId, collabUrl, user);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const readOnly = user.role === "VIEWER";
  const lesson = course?.lessons.find((l) => l.id === lessonId) ?? course?.lessons[0];

  const theme = useMemo(() => (course ? resolveTheme(course.theme) : null), [course?.theme]); // eslint-disable-line react-hooks/exhaustive-deps
  const css = useMemo(() => (theme ? themeToCss(theme) : ""), [theme]);

  if (!synced || !course || !lesson || !theme) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-ink-3" role="status">
        {status === "disconnected" ? "Can't reach the collaboration server. Retrying…" : "Opening course…"}
      </div>
    );
  }

  const lessonIndex = course.lessons.indexOf(lesson);
  return (
    <div className="grid h-screen grid-rows-[56px_1fr]">
      {/* ------------------------------------------------------------ top bar */}
      <header className="flex items-center gap-3 border-b border-line bg-white px-3">
        <Link href="/" className="btn-ghost px-2" aria-label="All courses">
          <ArrowLeft size={17} />
        </Link>
        <input
          aria-label="Course title"
          className="min-w-0 flex-1 truncate rounded-md bg-transparent px-2 py-1 text-[15px] font-semibold tracking-tight outline-none hover:bg-black/[0.04] focus:bg-black/[0.04]"
          value={course.title}
          readOnly={readOnly}
          onChange={(e) => setCourseFields(doc, { title: e.target.value })}
        />
        <div className="flex items-center -space-x-1.5" aria-label={`${peers.length} other editor${peers.length === 1 ? "" : "s"}`}>
          {peers.map((p) => (
            <span key={p.clientId} title={p.name} className="grid size-7 place-items-center rounded-full border-2 border-white text-[11px] font-bold text-white" style={{ background: p.color }}>
              {p.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
        </div>
        <span className="flex items-center gap-1.5 text-xs text-ink-3" role="status">
          <span className={`size-2 rounded-full ${status === "connected" ? "bg-emerald-500" : status === "connecting" ? "bg-amber-400" : "bg-red-500"}`} />
          {status === "connected" ? "Saved" : status === "connecting" ? "Connecting" : "Offline"}
        </span>
        <select
          aria-label="Theme"
          className="field h-8 w-36 py-0"
          value={course.theme.preset}
          disabled={readOnly}
          onChange={(e) => setCourseFields(doc, { theme: { preset: e.target.value } })}
        >
          {Object.values(PRESETS).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <a className="btn-ghost" href={`/api/courses/${courseId}/export`}>
          <Download size={15} /> JSON
        </a>
        {readOnly && (
          <span className="flex items-center gap-1 text-xs text-ink-3">
            <Lock size={12} /> View only
          </span>
        )}
      </header>

      <div className="grid min-h-0 grid-cols-[260px_1fr]">
        {/* ------------------------------------------------------------ outline */}
        <nav aria-label="Lessons" className="min-h-0 overflow-y-auto border-r border-line bg-white p-3">
          <p className="px-2 pb-2 text-[11px] font-semibold tracking-wide text-ink-3">LESSONS</p>
          <ol className="space-y-0.5">
            {course.lessons.map((l, i) => (
              <li key={l.id}>
                <button
                  onClick={() => setLessonId(l.id)}
                  aria-current={l.id === lesson.id ? "page" : undefined}
                  className={`flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition ${l.id === lesson.id ? "bg-accent/10 font-semibold text-ink" : "text-ink-2 hover:bg-black/[0.04]"}`}
                >
                  <span className="mt-px w-4 shrink-0 text-right text-xs tabular-nums text-ink-3">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{l.title}</span>
                    <span className="block text-xs font-normal text-ink-3">{l.blocks.length} blocks</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {!readOnly && (
            <button className="btn-ghost mt-2 w-full justify-start text-ink-3" onClick={() => setLessonId(addLesson(doc, { title: "Untitled lesson" }))}>
              <Plus size={15} /> Add lesson
            </button>
          )}
        </nav>

        {/* ------------------------------------------------------------- canvas */}
        <main className="min-h-0 overflow-y-auto bg-canvas p-6" aria-label="Lesson canvas">
          <style>{css}</style>
          <div className="cf-theme mx-auto max-w-[1180px] overflow-hidden rounded-xl shadow-[0_1px_3px_rgb(0_0_0/0.06),0_20px_50px_-20px_rgb(0_0_0/0.18)]" data-mode={theme.mode} data-surface="page">
            <MotionProvider tokens={theme.motion}>
              <RuntimeProvider courseId={course.id}>
                <header className="cf-lesson-header" data-surface="page" style={{ paddingBottom: 12 }}>
                  <div className="cf-lesson-header__inner">
                    <p className="cf-lesson-header__eyebrow">
                      Lesson {lessonIndex + 1} of {course.lessons.length}
                    </p>
                    <input
                      aria-label="Lesson title"
                      className="cf-lesson-header__title w-full bg-transparent outline-none"
                      value={lesson.title}
                      readOnly={readOnly}
                      onChange={(e) => updateLesson(doc, lesson.id, { title: e.target.value })}
                    />
                  </div>
                </header>
                {lesson.blocks.map((b) =>
                  b.type === "continue" ? (
                    <div key={b.id} className="cf-continue-marker" data-surface="page">
                      <span>{b.content.label} ▾</span>
                    </div>
                  ) : (
                    <BlockRenderer key={b.id} block={b} />
                  ),
                )}
                {lesson.blocks.length === 0 && <p className="p-16 text-center text-sm text-ink-3">This lesson has no blocks yet. Block editing arrives in the next step.</p>}
              </RuntimeProvider>
            </MotionProvider>
          </div>
        </main>
      </div>
    </div>
  );
}
