"use client";

import { BarChart3, BookOpen, GraduationCap, PlugZap, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createLtiLinkAction, ltiLinksAction, publishLtiLinkAction, turnOffLtiLinkAction } from "@/app/courses/lti-actions";
import { PackageLanguages, PublishLanguages, useTranslations } from "./PublishLanguages";

type Row = { id: string; title: string; version: number; publishedAt: Date; off: boolean; launches: number; lastLaunchAt: Date | null; languages: string[]; stats: { sessions: number; completed: number; passed: number; failed: number } | null };

/** Offer the course to connected LMSs (LTI 1.3): instructors then add it from their LMS; results go to its gradebook. */
export function LtiLinkDialog({ courseId, courseLocale = "en", readOnly, isOwner, onClose }: { courseId: string; courseLocale?: string; readOnly: boolean; isOwner: boolean; onClose: () => void }) {
  const [data, setData] = useState<{ links: Row[]; platforms: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  // Multi-language publishing: translations offered with the course (learners choose at launch).
  const translations = useTranslations(courseId);
  const [langs, setLangs] = useState<string[]>([]);
  const reload = useCallback(async () => {
    const r = await ltiLinksAction(courseId);
    if (r.ok) setData(r.data ?? null);
    else setNote({ text: r.error, error: true });
  }, [courseId]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(key);
    setNote(null);
    const r = await fn();
    setBusy(null);
    setNote(r.ok ? { text: done } : { text: r.error ?? "Something went wrong.", error: true });
    if (r.ok) await reload();
  }
  const live = data?.links.filter((l) => !l.off) ?? [];
  const small = "btn-ghost h-8 border border-line px-2 text-[12.5px]";
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lti-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="max-h-[90vh] w-[min(600px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="lti-title" className="flex items-center gap-2 text-[15px] font-semibold">
            <GraduationCap size={16} /> LMS link (LTI 1.3)
          </h2>
          <button className="btn-ghost h-8 w-8 p-0" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="space-y-4 px-5 py-4 text-sm">
          {data && data.platforms === 0 ? (
            // Nothing to offer the course to yet: say who connects an LMS and where, instead of controls that can't work.
            <div className="rounded-xl border border-line bg-canvas px-4 py-5 text-center">
              <span className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full bg-white text-ink-2 shadow-sm">
                <PlugZap size={18} aria-hidden />
              </span>
              <h3 className="text-[14px] font-semibold">No LMS is connected yet</h3>
              <p className="mx-auto mt-1 max-w-[46ch] text-ink-2">
                An organization owner connects your LMS (Moodle, Canvas, Blackboard, Brightspace…) once, for everyone. Then you can offer courses to it from here, and instructors add them from inside the LMS.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {isOwner ? (
                  <Link href="/admin/lti" className="btn-primary h-9">
                    Connect an LMS
                  </Link>
                ) : (
                  <span className="text-[13px] text-ink-3">Ask an owner to connect one in Admin → LMS connections.</span>
                )}
                <Link href="/help/lti#connect-your-lms-owners" className={small}>
                  <BookOpen size={14} /> How to connect an LMS
                </Link>
              </div>
            </div>
          ) : (
            <p className="text-ink-2">
              Offer this course to your connected LMSs. Instructors add it from the LMS (as an external tool activity) without uploading a package; learners open it there, their progress is kept here, and their result goes to the LMS gradebook. <b>Publish update</b> sends your latest changes to every LMS at once.
            </p>
          )}
          {data && data.platforms > 0 && !readOnly && live.length === 0 && (
            <div className="space-y-3">
              <PublishLanguages courseLocale={courseLocale} value={langs} onChange={setLangs} translations={translations} />
              <button className="btn-primary h-9" disabled={busy !== null} onClick={() => run("new", () => createLtiLinkAction(courseId, langs), "The course is now offered to your LMSs.")}>
                <GraduationCap size={15} /> {busy === "new" ? "Publishing…" : "Offer to LMSs"}
              </button>
            </div>
          )}
          {note && (
            <p role={note.error ? "alert" : "status"} className={`rounded-lg px-3 py-2 ${note.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-900"}`}>
              {note.text}
            </p>
          )}
          {data?.links.map((l) => (
            <div key={l.id} className="rounded-xl border border-line p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {l.title} {l.off && <span className="text-[12px] font-normal text-ink-3">(turned off)</span>}
                  </p>
                  {!readOnly && !l.off && <PackageLanguages courseLocale={courseLocale} languages={l.languages} translations={translations} busy={busy !== null} onPublish={(x) => run(`p${l.id}`, () => publishLtiLinkAction(l.id, x), "Update published: learners get it at their next launch.")} />}
                  <p className="text-[12.5px] text-ink-3">
                    Version {l.version} · {l.launches} launches · {l.stats?.sessions ?? 0} learners · {(l.stats?.completed ?? 0) + (l.stats?.passed ?? 0)} finished
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Link href={`/courses/${courseId}/shares/${l.id}`} className={small}>
                    <BarChart3 size={14} /> Results
                  </Link>
                  {!readOnly && !l.off && (
                    <>
                      <button className={small} disabled={busy !== null} onClick={() => run(`p${l.id}`, () => publishLtiLinkAction(l.id), "Update published: learners get it at their next launch.")}>
                        <Upload size={14} /> {busy === `p${l.id}` ? "Publishing…" : "Publish update"}
                      </button>
                      <button className={small} disabled={busy !== null} onClick={() => run(`o${l.id}`, () => turnOffLtiLinkAction(l.id), "Turned off: LMS activities using it no longer open.")}>
                        Turn off
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
