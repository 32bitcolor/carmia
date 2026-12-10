import { Check, Loader2, TriangleAlert } from "lucide-react";
import type { RunProgress } from "@/lib/capture-refresh";

const dur = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} minute${m === 1 ? "" : "s"}` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const route = (url?: string) => {
  if (!url) return "";
  try {
    const u = new URL(url);
    return (u.hash || u.pathname).slice(0, 80);
  } catch {
    return url.slice(0, 80);
  }
};

/**
 * A screenshot run's progress: the steps (sign in and find pages, for "Capture every page"; then
 * capture), a bar with how many are done, what's happening now, and roughly how long is left.
 * Server-rendered; the run page refreshes itself every few seconds while it runs.
 */
export function RunProgressPanel({ progress: p, status, crawl, startedAt, finishedAt, failed = 0, checked = 0 }: { progress: RunProgress; status: string; crawl: boolean; startedAt: Date; finishedAt: Date | null; failed?: number; checked?: number }) {
  const running = status === "running";
  // A run "finishes" even when screenshots failed: all failed reads as failed, some as a warning.
  const allFailed = !running && checked > 0 && failed === checked;
  const someFailed = !running && failed > 0 && !allFailed;
  const phase = running ? (p.phase ?? (crawl ? "signing-in" : "capturing")) : "done";
  const steps = crawl ? (["signing-in", "finding", "capturing", "done"] as const) : (["capturing", "done"] as const);
  const names: Record<string, string> = { "signing-in": "Sign in", finding: "Find pages", capturing: "Take screenshots", done: "Done" };
  const at = (steps as readonly string[]).indexOf(phase);
  const total = p.total ?? 0;
  const done = Math.min(p.done ?? 0, total);
  const pct = phase === "done" ? 100 : phase === "capturing" && total ? Math.round((done / total) * 100) : null;
  const elapsed = p.capturingSince ? Date.now() - Date.parse(p.capturingSince) : 0;
  const left = phase === "capturing" && done > 0 && total > done ? (elapsed / done) * (total - done) : null;

  const now =
    phase === "signing-in"
      ? "Signing in to the app…"
      : phase === "finding"
        ? `Following the app's links: ${p.found ?? 0} page${p.found === 1 ? "" : "s"} found so far${p.checking ? ` (checking ${route(p.checking)})` : ""}…`
        : phase === "capturing"
          ? total
            ? `Screenshot ${Math.min(done + 1, total)} of ${total}${p.current ? `: ${p.current}` : ""}${left ? ` · about ${dur(left)} left` : ""}`
            : "Getting ready…"
          : status === "failed"
            ? "The run stopped with an error (see below)."
            : `Finished${finishedAt ? ` in ${dur(finishedAt.getTime() - startedAt.getTime())}` : ""}.${failed ? ` ${failed} of ${checked} screenshot${checked === 1 ? "" : "s"} failed (see below).` : ""}`;

  return (
    <section aria-label="Progress" className="card space-y-4 p-5">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]" aria-label="Steps">
        {steps.map((s, i) => {
          const state = (status === "failed" || allFailed) && i === at ? "failed" : someFailed && i === at ? "warn" : i < at || phase === "done" ? "done" : i === at ? "now" : "next";
          return (
            <li key={s} className="flex items-center gap-2" aria-current={state === "now" ? "step" : undefined}>
              {i > 0 && <span className="h-px w-6 bg-line" aria-hidden />}
              <span className={`grid size-6 place-items-center rounded-full text-[11.5px] font-semibold ${state === "done" ? "bg-emerald-600 text-white" : state === "now" ? "bg-accent text-white" : state === "failed" ? "bg-red-600 text-white" : state === "warn" ? "bg-amber-500 text-white" : "bg-canvas text-ink-3 ring-1 ring-line"}`}>
                {state === "done" ? <Check size={13} aria-hidden /> : state === "failed" || state === "warn" ? <TriangleAlert size={12} aria-hidden /> : state === "now" && running ? <Loader2 size={13} className="animate-spin" aria-hidden /> : i + 1}
              </span>
              <span className={state === "now" ? "font-semibold text-ink" : state === "done" ? "text-ink-2" : "text-ink-3"}>
                {s === "done" && allFailed ? "Failed" : s === "done" && someFailed ? "Done, with failures" : names[s]}
                <span className="sr-only">{state === "done" ? " (done)" : state === "now" ? " (in progress)" : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div>
        <div
          role="progressbar"
          aria-label="Run progress"
          aria-valuemin={0}
          aria-valuemax={100}
          {...(pct !== null ? { "aria-valuenow": pct, "aria-valuetext": phase === "done" ? "Done" : `${done} of ${total} screenshots` } : { "aria-valuetext": names[phase] })}
          className="h-2.5 overflow-hidden rounded-full bg-canvas ring-1 ring-line"
        >
          {pct !== null ? (
            <div className={`h-full rounded-full transition-[width] duration-700 ${status === "failed" || allFailed ? "bg-red-600" : someFailed ? "bg-amber-500" : phase === "done" ? "bg-emerald-600" : "bg-accent"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
          ) : (
            <div className="h-full w-1/3 rounded-full bg-accent/70 motion-safe:animate-[cf-indeterminate_1.4s_ease-in-out_infinite]" />
          )}
        </div>
        <p className="mt-2 text-[13.5px] text-ink-2" role="status" aria-live="polite">
          {now}
        </p>
      </div>
    </section>
  );
}
