"use client";

import type { Course, Tracking } from "@courseforge/schema";
import { Download, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";

const STANDARDS = [
  { id: "scorm12", label: "SCORM 1.2", hint: "Works in nearly every LMS. The safest choice when unsure." },
  { id: "scorm2004", label: "SCORM 2004", hint: "4th edition. Separate completion and pass/fail, progress." },
  { id: "cmi5", label: "cmi5", hint: "Modern xAPI-based standard with LMS rules. Recommended when supported." },
  { id: "xapi", label: "xAPI (Tin Can)", hint: "Detailed learning records to an LRS." },
] as const;

const REPORTS: { id: Tracking["report"]; label: string }[] = [
  { id: "completed-incomplete", label: "Complete / Incomplete" },
  { id: "passed-incomplete", label: "Passed / Incomplete" },
  { id: "passed-failed", label: "Passed / Failed" },
  { id: "completed-failed", label: "Complete / Failed" },
];

/** Choose an LMS standard and how progress is reported, then download the package. Tracking is saved with the course. */
export function LmsExportDialog({ course, readOnly, onTracking, onClose }: { course: Course; readOnly: boolean; onTracking: (patch: Partial<Tracking>) => void; onClose: () => void }) {
  const [standard, setStandard] = useState<(typeof STANDARDS)[number]["id"]>("scorm12");
  const t = course.tracking;
  const quizzes = course.lessons.filter((l) => l.type === "quiz");
  const byQuiz = t.completeBy === "quiz" && quizzes.length > 0;

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const label = "mb-1.5 block text-[13px] font-semibold text-ink-2";
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lms-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="max-h-[90vh] w-[min(640px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="lms-title" className="text-[15px] font-semibold">
            Export for an LMS
          </h2>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="space-y-5 p-5">
          <fieldset>
            <legend className={label}>Standard</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {STANDARDS.map((s) => (
                <label key={s.id} className={`cursor-pointer rounded-xl border p-3 transition has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${standard === s.id ? "border-accent bg-accent/[0.04] ring-2 ring-accent/15" : "border-line hover:border-ink-3/40"}`}>
                  <input type="radio" name="standard" className="sr-only" checked={standard === s.id} onChange={() => setStandard(s.id)} />
                  <span className="block text-sm font-semibold">{s.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-2">{s.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset disabled={readOnly} className="space-y-4">
            <legend className={label}>Tracking (saved with the course)</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="t-by">
                  Learners finish by
                </label>
                <select id="t-by" className="field h-9" value={byQuiz ? "quiz" : "lessons"} onChange={(e) => onTracking({ completeBy: e.target.value as Tracking["completeBy"] })}>
                  <option value="lessons">Viewing lessons</option>
                  <option value="quiz" disabled={!quizzes.length}>
                    Passing a quiz{quizzes.length ? "" : " (add a quiz first)"}
                  </option>
                </select>
              </div>
              {byQuiz ? (
                <div>
                  <label className={label} htmlFor="t-quiz">
                    Quiz
                  </label>
                  <select id="t-quiz" className="field h-9" value={t.quizLessonId ?? quizzes.at(-1)!.id} onChange={(e) => onTracking({ quizLessonId: e.target.value })}>
                    {quizzes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.title} (pass at {q.quiz?.passingScore ?? 80}%)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className={label} htmlFor="t-threshold">
                    Lessons to view
                  </label>
                  <select id="t-threshold" className="field h-9" value={t.lessonThreshold} onChange={(e) => onTracking({ lessonThreshold: Number(e.target.value) })}>
                    {[100, 90, 80, 75, 50, 25].map((n) => (
                      <option key={n} value={n}>
                        {n === 100 ? "All lessons" : `${n}% of lessons`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div>
              <label className={label} htmlFor="t-report">
                Report to the LMS as
              </label>
              <select id="t-report" className="field h-9" value={t.report} onChange={(e) => onTracking({ report: e.target.value as Tracking["report"] })}>
                {REPORTS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              {t.report.endsWith("failed") && !byQuiz && !quizzes.length && <p className="mt-1 text-xs text-ink-3">“Failed” needs a quiz; without one the course reports incomplete until finished.</p>}
            </div>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.exitButton} onChange={(e) => onTracking({ exitButton: e.target.checked })} />
              <span>Show an “Exit course” button</span>
            </label>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.resetOnRelaunch} onChange={(e) => onTracking({ resetOnRelaunch: e.target.checked })} />
              <span>Start fresh on every launch (don’t resume)</span>
            </label>
          </fieldset>

          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-xs text-ink-3">Quiz answers are reported question by question. Media and fonts are included, so the package needs no internet.</p>
            <a className="btn-primary shrink-0" href={`/api/courses/${course.id}/export?format=${standard}`} download onClick={() => setTimeout(onClose, 300)}>
              <Download size={15} /> Download
            </a>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
