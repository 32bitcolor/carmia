"use client";

import type { Course, Tracking } from "@carmia/schema";
import { Download, Radio, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { createLivePackageAction, livePackagesAction, publishLivePackageAction, revokeLivePackageAction, setLivePackageOptionsAction } from "@/app/courses/live-actions";
import { PackageLanguages, PublishLanguages, useTranslations } from "./PublishLanguages";

const STANDARDS = [
  { id: "scorm12", label: "SCORM 1.2", hint: "Works in nearly every LMS. The safest choice when unsure." },
  { id: "scorm2004", label: "SCORM 2004", hint: "Separate completion and pass/fail, progress. 4th edition unless you choose another." },
  { id: "cmi5", label: "cmi5", hint: "Modern xAPI-based standard with LMS rules. Recommended when supported." },
  { id: "xapi", label: "xAPI (Tin Can)", hint: "Detailed learning records to an LRS." },
] as const;

const STANDARD_LABEL: Record<string, string> = Object.fromEntries(STANDARDS.map((s) => [s.id, s.label]));
type LivePkg = { id: string; title: string; standard: string; version: number; publishedAt: Date; revoked: boolean; launches: number; lastLaunchAt: Date | null; notifyUpdates: boolean; resetOnUpdate: boolean; languages: string[]; stats: { sessions: number; completed: number; passed: number; failed: number; avgScore: number | null; avgProgress: number | null } | null };

const REPORTS: { id: Tracking["report"]; label: string }[] = [
  { id: "completed-incomplete", label: "Complete / Incomplete" },
  { id: "passed-incomplete", label: "Passed / Incomplete" },
  { id: "passed-failed", label: "Passed / Failed" },
  { id: "completed-failed", label: "Complete / Failed" },
];

/** Choose an LMS standard and how progress is reported, then download the package. Tracking is saved with the course. */
export function LmsExportDialog({ course, readOnly, onTracking, onClose }: { course: Course; readOnly: boolean; onTracking: (patch: Partial<Tracking>) => void; onClose: () => void }) {
  const [standard, setStandard] = useState<(typeof STANDARDS)[number]["id"]>("scorm12");
  const [live, setLive] = useState(false);
  const [pkgs, setPkgs] = useState<LivePkg[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  // Multi-language publishing: translations that go into the same package.
  const translations = useTranslations(course.id);
  const [langs, setLangs] = useState<string[]>([]);
  const reload = useCallback(async () => {
    const r = await livePackagesAction(course.id);
    if (r.ok) setPkgs(r.data ?? []);
    else setNote({ text: r.error, error: true });
  }, [course.id]);
  useEffect(() => {
    if (live && !pkgs) void reload();
  }, [live, pkgs, reload]);
  const download = (id: string) => {
    const a = document.createElement("a");
    a.href = `/api/courses/${course.id}/live/${id}`;
    a.download = "";
    a.click();
  };
  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(key);
    setNote(null);
    const r = await fn();
    setBusy(null);
    setNote(r.ok ? { text: done } : { text: r.error ?? "Something went wrong.", error: true });
    if (r.ok) await reload();
  }
  const t = course.tracking;
  const quizzes = course.lessons.filter((l) => l.type === "quiz");
  const byQuiz = t.completeBy === "quiz" && quizzes.length > 0;
  const storylines = course.lessons.flatMap((l) => l.blocks.filter((b) => b.type === "storyline").map((b) => ({ id: b.id, lesson: l.title, name: (b.content as { title?: string; package?: { name?: string } }).title || (b.content as { package?: { name?: string } }).package?.name || "Storyline block" })));
  const byStoryline = t.completeBy === "storyline" && storylines.length > 0;

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const label = "mb-1.5 block text-[13px] font-semibold text-ink-2";
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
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
            <legend className={label}>Package</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { live: false, title: "Full package", hint: "Everything inside: works offline. Re-upload to update.", Icon: Download },
                { live: true, title: "Live package", hint: "Upload once, then publish updates from here. Needs a connection to this server.", Icon: Radio },
              ].map((o) => (
                <label key={o.title} className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 transition has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${live === o.live ? "border-accent bg-accent/[0.04] ring-2 ring-accent/15" : "border-line hover:border-ink-3/40"}`}>
                  <input type="radio" name="package" className="sr-only" checked={live === o.live} onChange={() => setLive(o.live)} />
                  <o.Icon size={16} className="mt-0.5 shrink-0 text-ink-2" aria-hidden />
                  <span>
                    <span className="block text-sm font-semibold">{o.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-2">{o.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className={label}>Standard</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STANDARDS.map((s) => (
                <label key={s.id} className={`cursor-pointer rounded-xl border p-3 transition has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${standard === s.id ? "border-accent bg-accent/[0.04] ring-2 ring-accent/15" : "border-line hover:border-ink-3/40"}`}>
                  <input type="radio" name="standard" className="sr-only" checked={standard === s.id} onChange={() => setStandard(s.id)} />
                  <span className="block text-sm font-semibold">{s.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-2">{s.hint}</span>
                </label>
              ))}
            </div>
            {standard === "scorm2004" && (
              <div className="mt-3">
                <label className={label} htmlFor="t-edition">
                  SCORM 2004 edition
                </label>
                <select id="t-edition" className="field h-9 sm:w-1/2" disabled={readOnly} value={t.scormEdition ?? "4th"} onChange={(e) => onTracking({ scormEdition: e.target.value as Tracking["scormEdition"] })}>
                  <option value="4th">4th edition (recommended)</option>
                  <option value="3rd">3rd edition</option>
                  <option value="2nd">2nd edition</option>
                </select>
                {(t.scormEdition ?? "4th") !== "4th" && <p className="mt-1 text-xs text-ink-2">For older LMSs that reject 4th edition. Resume data is kept under 4,000 characters, as these editions require.</p>}
              </div>
            )}
          </fieldset>

          <PublishLanguages courseLocale={course.locale || "en"} value={langs} onChange={setLangs} translations={translations} />

          <fieldset disabled={readOnly} className="space-y-4">
            <legend className={label}>Tracking (saved with the course)</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="t-by">
                  Learners finish by
                </label>
                <select id="t-by" className="field h-9" value={byQuiz ? "quiz" : byStoryline ? "storyline" : "lessons"} onChange={(e) => onTracking({ completeBy: e.target.value as Tracking["completeBy"] })}>
                  <option value="lessons">Viewing lessons</option>
                  <option value="quiz" disabled={!quizzes.length}>
                    Passing a quiz{quizzes.length ? "" : " (add a quiz first)"}
                  </option>
                  <option value="storyline" disabled={!storylines.length}>
                    A Storyline block{storylines.length ? "" : " (add one first)"}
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
              ) : byStoryline ? (
                <div>
                  <label className={label} htmlFor="t-storyline">
                    Storyline block
                  </label>
                  <select id="t-storyline" className="field h-9" value={storylines.some((s) => s.id === t.storylineBlockId) ? t.storylineBlockId : storylines[0]!.id} onChange={(e) => onTracking({ storylineBlockId: e.target.value })}>
                    {storylines.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.lesson})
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
              {byStoryline && (
                <p className="mt-1 text-xs text-ink-2">
                  The block's own result decides: publish it from Storyline for LMS (SCORM 1.2 or 2004) with a trigger that completes the course, then upload that zip. Its score and pass or fail go to the LMS.
                </p>
              )}
              {t.report.endsWith("failed") && !byQuiz && !byStoryline && !quizzes.length && <p className="mt-1 text-xs text-ink-3">“Failed” needs a quiz; without one the course reports incomplete until finished.</p>}
            </div>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.exitButton} onChange={(e) => onTracking({ exitButton: e.target.checked })} />
              <span>Show an “Exit course” button</span>
            </label>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.resetOnRelaunch} onChange={(e) => onTracking({ resetOnRelaunch: e.target.checked })} />
              <span>Start fresh on every launch (don’t resume)</span>
            </label>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.resetOnUpdate} disabled={t.resetOnRelaunch} onChange={(e) => onTracking({ resetOnUpdate: e.target.checked })} />
              <span>
                Reset progress after updates
                <span className="block text-xs text-ink-3">When you upload a newer version of this package to the LMS, learners start again. Completions the LMS already recorded are kept.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.hideCover} onChange={(e) => onTracking({ hideCover: e.target.checked })} />
              <span>Hide the cover page (open on the first lesson)</span>
            </label>
            <label className="flex items-start gap-2 text-[13px] text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={t.lmsOnly} onChange={(e) => onTracking({ lmsOnly: e.target.checked })} />
              <span>Only load in an LMS (opening the files directly shows a message)</span>
            </label>
          </fieldset>

          {live && (
            <section aria-labelledby="live-list" className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id="live-list" className={label}>
                  Live packages for this course
                </h3>
                <span className="flex gap-3">
                  <a className="text-[12.5px] font-semibold text-accent hover:underline" href={`/courses/${course.id}/questions`} target="_blank" rel="noopener">
                    Question results
                  </a>
                  {course.lessons.some((l) => l.blocks.some((b) => b.type === "survey")) && (
                    <a className="text-[12.5px] font-semibold text-accent hover:underline" href={`/courses/${course.id}/surveys`} target="_blank" rel="noopener">
                      Survey results
                    </a>
                  )}
                </span>
              </div>
              {pkgs === null ? (
                <p className="text-xs text-ink-3">Loading…</p>
              ) : pkgs.length === 0 ? (
                <p className="text-xs text-ink-3">None yet. Create one below, upload it to your LMS, and publish updates here whenever the course changes.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {pkgs.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-[13px] font-semibold ${p.revoked ? "text-ink-3 line-through" : ""}`}>{p.title}</p>
                        <p className="text-xs text-ink-3">
                          {STANDARD_LABEL[p.standard] ?? p.standard} · version {p.version}, published {new Date(p.publishedAt).toLocaleString()} · {p.launches} launch{p.launches === 1 ? "" : "es"}
                          {p.revoked ? " · turned off" : ""}
                        </p>
                        {p.stats && (
                          <p className="text-xs text-ink-3">
                            {p.stats.completed + p.stats.passed + p.stats.failed} of {p.stats.sessions} finished
                            {p.stats.passed + p.stats.failed > 0 ? ` · ${p.stats.passed} passed` : ""}
                            {p.stats.avgScore !== null ? ` · average score ${p.stats.avgScore}%` : ""}
                            <span className="sr-only">, from learners&rsquo; browsers, without names</span>
                          </p>
                        )}
                        {!p.revoked && !readOnly && (
                          <PackageLanguages courseLocale={course.locale || "en"} languages={p.languages} translations={translations} busy={busy === p.id} onPublish={(l) => run(p.id, () => publishLivePackageAction(p.id, l), `Published with ${l.length ? "the chosen languages" : "this course's language only"}. Learners get version ${p.version + 1} at their next launch.`)} />
                        )}
                        {!p.revoked && (
                          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-2.5 text-[12.5px] text-ink-2">
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" checked={p.notifyUpdates} disabled={readOnly || busy === p.id} onChange={(e) => run(p.id, () => setLivePackageOptionsAction(p.id, { notifyUpdates: e.target.checked }), "Saved. Learners see it at their next launch.")} />
                              Tell learners about updates
                            </label>
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" checked={p.resetOnUpdate} disabled={readOnly || busy === p.id} onChange={(e) => run(p.id, () => setLivePackageOptionsAction(p.id, { resetOnUpdate: e.target.checked }), "Saved. Learners see it at their next launch.")} />
                              Reset progress after updates
                            </label>
                          </div>
                        )}
                      </div>
                      {!p.revoked && !readOnly && (
                        <>
                          <button className="btn-ghost h-8 border border-line px-2 text-[12.5px]" disabled={busy === p.id} onClick={() => run(p.id, () => publishLivePackageAction(p.id), `Published. Learners get version ${p.version + 1} at their next launch.`)}>
                            <Upload size={14} /> Publish update
                          </button>
                          <button className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => download(p.id)} aria-label={`Download ${p.title} again`}>
                            <Download size={14} />
                          </button>
                          <button className="btn-ghost h-8 px-2 text-[12.5px] text-red-700" disabled={busy === p.id} onClick={() => confirm("Turn off this live package? Learners who launch it will see that the course has been withdrawn. This can't be undone.") && run(p.id, () => revokeLivePackageAction(p.id), "Turned off.")}>
                            Turn off
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <p role="status" className={`min-h-4 text-xs ${note?.error ? "text-red-700" : "text-ink-2"}`}>
            {note?.text}
          </p>

          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            {live ? (
              <>
                <p className="text-xs text-ink-3">The package holds no course content: every launch loads the published version from this server, with the latest player. Tracking settings are published with it.</p>
                <button
                  className="btn-primary shrink-0"
                  disabled={readOnly || busy === "new"}
                  onClick={async () => {
                    setBusy("new");
                    setNote(null);
                    const r = await createLivePackageAction(course.id, standard, langs);
                    setBusy(null);
                    if (!r.ok) return setNote({ text: r.error, error: true });
                    download(r.data!.id);
                    setNote({ text: "Created. Upload the downloaded file to your LMS once; publish updates here." });
                    await reload();
                  }}
                >
                  <Radio size={15} /> Create live package
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-ink-3">Quiz answers are reported question by question. Media and fonts are included, so the package needs no internet.</p>
                <a className="btn-primary shrink-0" href={`/api/courses/${course.id}/export?format=${standard}${langs.length ? `&languages=${encodeURIComponent(langs.join(","))}` : ""}`} download onClick={() => setTimeout(onClose, 300)}>
                  <Download size={15} /> Download
                </a>
              </>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
