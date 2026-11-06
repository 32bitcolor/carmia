import "@courseforge/schema/labels/blocks";
import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useT } from "./core.tsx";

const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Step pacing's navigator (Rise's Stepped): the page snaps to one screen per
 * step (.cf-step); this adds an indicator at the side (dots or numbers, each a
 * button), previous / next arrows, and Start over on the last step. Arrow keys
 * and Page Up / Down move between steps too (the page scroll-snaps).
 */
export default function StepNav({ indicator, watch }: { indicator: "dots" | "numbers" | "none"; watch: unknown }) {
  const t = useT();
  const [steps, setSteps] = useState<HTMLElement[]>([]);
  const [current, setCurrent] = useState(-1);

  // Snap the page while a stepped lesson is showing.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-cf-stepped", "");
    return () => root.removeAttribute("data-cf-stepped");
  }, []);
  // Find the steps (again whenever a Continue gate opens more of the lesson).
  useEffect(() => {
    setSteps([...document.querySelectorAll<HTMLElement>("[data-cf-step]")]);
  }, [watch]);
  // Which step is on screen.
  useEffect(() => {
    if (!steps.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(steps.indexOf(e.target as HTMLElement));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    steps.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [steps]);

  const go = useCallback(
    (i: number) => {
      const el = i < 0 ? document.querySelector<HTMLElement>(".cf-lesson-header") : steps[i];
      el?.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "start" });
    },
    [steps],
  );
  if (steps.length < 2) return null;
  const last = current === steps.length - 1;
  const total = steps.length;
  return (
    <nav className="cf-stepnav" aria-label={t("steps")} data-surface="page">
      <button className="cf-stepnav__arrow" aria-label={t("previousStep")} disabled={current <= -1} onClick={() => go(current - 1)}>
        <ArrowUp size="1.1em" aria-hidden />
      </button>
      {indicator !== "none" && (
        <ol className="cf-stepnav__list" data-kind={indicator} data-surface="inverse">
          {steps.map((_, i) => (
            <li key={i}>
              <button
                className="cf-stepnav__dot"
                aria-current={i === current ? "step" : undefined}
                aria-label={i === current ? t("currentStep", { n: i + 1, total }) : t("stepOf", { n: i + 1, total })}
                onClick={() => go(i)}
              >
                {indicator === "numbers" ? (i === current ? `${i + 1} / ${total}` : "") : ""}
              </button>
            </li>
          ))}
        </ol>
      )}
      {last ? (
        <button className="cf-stepnav__arrow" aria-label={t("startOver")} onClick={() => go(-1)}>
          <RotateCcw size="1.05em" aria-hidden />
        </button>
      ) : (
        <button className="cf-stepnav__arrow" aria-label={t("nextStep")} onClick={() => go(current + 1)}>
          <ArrowDown size="1.1em" aria-hidden />
        </button>
      )}
    </nav>
  );
}
