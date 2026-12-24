"use client";

import Link from "next/link";
import { validateCourse, type Issue } from "@carmia/quality";
import type { Course } from "@carmia/schema";
import { AlertCircle, AlertTriangle, CheckCircle2, Lightbulb, X } from "lucide-react";
import { useMemo } from "react";

const ICON = { error: AlertCircle, warning: AlertTriangle, suggestion: Lightbulb } as const;
const TONE = { error: "text-red-700", warning: "text-amber-700", suggestion: "text-ink-3" } as const;
const LABEL = { error: "Must fix", warning: "Should fix", suggestion: "Suggestion" } as const;

/**
 * "Check course": accessibility, broken links and references, and instructional
 * design advice, from the same checker AI assistants use (validate_course).
 * Clicking an issue takes you to its lesson and block.
 */
export function CheckPanel({ course, onGo, onAltText, onClose }: { course: Course; /** Open the list of pictures to describe. */ onAltText: () => void; onGo: (lessonId?: string, blockId?: string) => void; onClose: () => void }) {
  const report = useMemo(() => validateCourse(course), [course]);
  const lessonTitle = (id?: string) => course.lessons.find((l) => l.id === id)?.title;
  // Pictures are described in one place, instead of one line here for each.
  const pictures = report.issues.filter((i) => i.code === "alt-missing").length;
  const groups = (["error", "warning", "suggestion"] as const).map((sev) => [sev, report.issues.filter((i) => i.severity === sev && i.code !== "alt-missing")] as const).filter(([sev, list]) => list.length || (sev === "error" && pictures));
  return (
    <aside aria-label="Course check" className="flex min-h-0 flex-col border-l border-line bg-white">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        <span className="flex-1 text-sm font-semibold">Check course</span>
        <button type="button" className="btn-ghost h-7 px-1.5" onClick={onClose} aria-label="Close check">
          <X size={15} />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <p className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold ${report.counts.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`} role="status">
          {report.counts.error ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          {report.counts.error ? `${report.counts.error} to fix before publishing` : "Ready to publish"}
          <span className="ml-auto font-normal text-ink-2">
            {report.counts.warning} warning{report.counts.warning === 1 ? "" : "s"} · {report.counts.suggestion} suggestion{report.counts.suggestion === 1 ? "" : "s"}
          </span>
        </p>
        {groups.map(([sev, list]) => {
          const Icon = ICON[sev];
          return (
            <section key={sev} aria-label={LABEL[sev]}>
              <h3 className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-3">{LABEL[sev].toUpperCase()}</h3>
              {sev === "error" && pictures > 0 && (
                <div className="mb-1 flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px]">
                  <Icon size={15} className={`shrink-0 ${TONE.error}`} />
                  <span className="flex-1">{pictures === 1 ? "A picture has" : `${pictures} pictures have`} no alt text.</span>
                  <button type="button" className="btn-primary h-8 shrink-0 px-2.5 text-[12.5px]" onClick={onAltText}>
                    Add alt text
                  </button>
                </div>
              )}
              <ul className="space-y-1">
                {list.map((i: Issue, n) => (
                  <li key={n}>
                    <button type="button" className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-black/[0.04] disabled:hover:bg-transparent" disabled={!i.lessonId} onClick={() => onGo(i.lessonId, i.blockId)}>
                      <Icon size={15} className={`mt-0.5 shrink-0 ${TONE[sev]}`} />
                      <span>
                        {i.message}
                        {lessonTitle(i.lessonId) && <span className="block text-[11.5px] text-ink-3">{lessonTitle(i.lessonId)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <p className="text-[12px] text-ink-3">
          Checks alt text, captions, broken links and references, quiz answer keys, scenario paths and common design pitfalls. <Link href="/help/accessibility" className="underline underline-offset-2">About the check</Link>
        </p>
      </div>
    </aside>
  );
}
