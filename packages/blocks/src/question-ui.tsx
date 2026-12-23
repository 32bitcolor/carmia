import { plainWords } from "@carmia/schema/text-style";
import "@carmia/schema/labels/questions";
import { AnimatePresence, motion, useMotionTokens } from "@carmia/motion";
import { ArrowDown, ArrowUp, Check, GripVertical, X } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useEffect, useId, useMemo, useState, type CSSProperties, type RefObject } from "react";
import type { LabelKey, T } from "@carmia/schema/labels";
import { NarrationSlot, Rich, useT, Said } from "./core.tsx";
import { VideoSlot } from "./media-blocks.tsx";
import { numericOf, scaleOf, shuffled, wordCount, type Answer, type QuestionData } from "./questions.ts";

/** The LaTeX of an answer that is nothing but a formula: drawn math doesn't name a control. */
const onlyMath = (html: string) => (html.includes("data-math") && !html.replace(/<[^>]*>/g, "").trim() ? plainWords(html) : undefined);

/**
 * Once a question's feedback has opened, bring the row under it (Next, Try again) into view, so the feedback above
 * it is on screen too: on a laptop it otherwise opens below the fold, with only its first line showing.
 */
export function useFeedbackInView(open: boolean, actions: RefObject<HTMLElement | null>) {
  const { tokens, reduced } = useMotionTokens();
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => actions.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" }), reduced ? 0 : tokens.durationBase * 1000 + 40);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * The author's colors for right and wrong answers, solved for contrast against the card they're on (text needs
 * 4.5:1). Null without any. `at` changes when the card does.
 */
export function useAnswerColors(colors: { correct?: string; incorrect?: string } | undefined, root: RefObject<HTMLElement | null>, card: string, at?: unknown) {
  const [solved, setSolved] = useState<Record<string, string> | null>(null);
  const { correct, incorrect } = colors ?? {};
  useEffect(() => {
    if (!correct && !incorrect) return void setSolved(null);
    let live = true;
    void import("@carmia/design").then(({ solve }) => {
      const el = root.current?.querySelector(card) ?? root.current;
      if (!live || !el) return;
      const css = getComputedStyle(el);
      const bg = css.getPropertyValue("--cf-bg").trim() || "#ffffff";
      // Both are always set (the theme's own color for the one not chosen), so the CSS needs no fallback.
      setSolved({
        "--cf-quiz-correct": correct ? solve(correct, bg, 4.5).hex : css.getPropertyValue("--cf-success").trim(),
        "--cf-quiz-incorrect": incorrect ? solve(incorrect, bg, 4.5).hex : css.getPropertyValue("--cf-danger").trim(),
      });
    });
    return () => {
      live = false;
    };
  }, [correct, incorrect, at]); // eslint-disable-line react-hooks/exhaustive-deps
  return solved;
}

interface QuestionInputProps {
  q: QuestionData;
  answer: Answer;
  onAnswer: (a: Answer) => void;
  /** Answer locked in (graded). */
  submitted: boolean;
  /** Show which answers were right (after submitting). */
  reveal: boolean;
  /** With reveal: mark only the learner's own picks right or wrong, never the unpicked right answers (Rise's "Show selected"). */
  selectedOnly?: boolean;
  /** Seed for shuffling answers (stable across renders). */
  seed: string;
  shuffleChoices?: boolean;
}

/** A question's media beyond its image: a video and audio narration (Rise's question media and audio). */
export function QuestionMedia({ q }: { q: QuestionData }) {
  const t = useT();
  return (
    <>
      <VideoSlot video={q.video} />
      {q.narration?.src && <NarrationSlot narration={q.narration} label={t("questionAudio")} />}
    </>
  );
}

/** The answering UI for every question kind. Stateless: the caller owns the answer and grading. */
export function QuestionInput(p0: QuestionInputProps) {
  // "Show selected" reveals the learner's own picks only: kinds whose reveal shows the right answer itself
  // (fill-in, matching, ordering, numeric) don't reveal it.
  const p = p0.selectedOnly && !["single", "multiple", "hotspot"].includes(p0.q.kind) ? { ...p0, reveal: false } : p0;
  switch (p.q.kind) {
    case "fill-in":
      return <FillIn {...p} />;
    case "matching":
      return <Matching {...p} />;
    case "ordering":
      return <Ordering {...p} />;
    case "hotspot":
      return <Hotspot {...p} />;
    case "numeric":
      return <NumericInput {...p} />;
    case "likert":
      return <Likert {...p} />;
    case "reflection":
      return <Reflection {...p} />;
    default:
      return <Choices {...p} />;
  }
}

const HINTS: Record<QuestionData["kind"], LabelKey> = {
  single: "chooseOne",
  multiple: "selectAll",
  "fill-in": "typeAnswer",
  matching: "matchEach",
  ordering: "putInOrder",
  hotspot: "clickImagePart",
  numeric: "enterNumber",
  likert: "rateStatement",
  reflection: "reflect",
};
const multiHotspot = (q: QuestionData) => (q.regions ?? []).filter((r) => r.correct).length > 1;

export const promptHint = (q: QuestionData, t: T) => t(q.kind === "hotspot" && multiHotspot(q) ? "clickImageParts" : q.kind === "numeric" && numericOf(q).input === "slider" ? "chooseValue" : HINTS[q.kind] ?? HINTS.single);

/** Confidence levels a learner can give before submitting. */
const CONFIDENCE = [
  { value: 1, label: "guessing" },
  { value: 2, label: "fairlySure" },
  { value: 3, label: "certain" },
] as const;
export type Confidence = 1 | 2 | 3;

/** "How sure are you?", asked before submitting when the question turns it on. */
export function ConfidencePicker({ value, onChange, disabled }: { value: Confidence | undefined; onChange: (c: Confidence) => void; disabled: boolean }) {
  const uid = useId();
  const t = useT();
  return (
    <fieldset className="cf-confidence" disabled={disabled}>
      <legend className="cf-confidence__legend">{t("howSure")}</legend>
      <div className="cf-confidence__options">
        {CONFIDENCE.map((c) => (
          <label key={c.value} className="cf-confidence__option" data-state={value === c.value ? "selected" : "idle"}>
            <input type="radio" className="cf-sr" name={`${uid}-c`} checked={value === c.value} onChange={() => onChange(c.value)} />
            {t(c.label)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Choices({ q, answer, onAnswer, submitted, reveal, selectedOnly, seed, shuffleChoices }: QuestionInputProps) {
  const { reduced } = useMotionTokens();
  const t = useT();
  const uid = useId();
  const multiple = q.kind === "multiple";
  const selected = new Set(answer as string[]);
  const choices = useMemo(() => (shuffleChoices ? shuffled(q.choices, seed) : q.choices), [q.choices, seed, shuffleChoices]);
  const pick = (id: string) => {
    if (submitted) return;
    if (!multiple) return onAnswer([id]);
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onAnswer([...n]);
  };
  return (
    <fieldset className="cf-kc__choices" disabled={submitted}>
      <legend className="cf-sr">{t("answerChoices")}</legend>
      {choices.map((c) => {
        const isSel = selected.has(c.id);
        // Without reveal, a submitted answer stays neutral: the verdict is shown, not the key.
        const state = !submitted ? (isSel ? "selected" : "idle") : !reveal ? (isSel ? "selected" : "idle") : selectedOnly ? (isSel ? (c.correct ? "correct" : "incorrect") : "idle") : c.correct ? "correct" : isSel ? "incorrect" : "idle";
        return (
          <label key={c.id} className="cf-choice" data-state={state}>
            <input type={multiple ? "checkbox" : "radio"} name={`${uid}-q`} checked={isSel} onChange={() => pick(c.id)} className="cf-sr" aria-label={onlyMath(c.text)} />
            <span className="cf-choice__control" data-shape={multiple ? "square" : "round"} aria-hidden>
              <AnimatePresence initial={false}>
                {(isSel || state === "correct") && (
                  <motion.span
                    className="cf-choice__dot"
                    initial={reduced ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.4, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 28 }}
                  >
                    {state === "correct" ? <Check size="0.8em" strokeWidth={3.2} /> : state === "incorrect" ? <X size="0.8em" strokeWidth={3.2} /> : multiple ? <Check size="0.8em" strokeWidth={3.2} /> : null}
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            <Rich html={c.text} as="span" className="cf-choice__text" />
            {submitted && (state === "correct" || state === "incorrect") && <span className="cf-sr">{state === "correct" ? "(correct answer)" : "(your answer, incorrect)"}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}

function FillIn({ q, answer, onAnswer, submitted, reveal }: QuestionInputProps) {
  const id = useId();
  const t = useT();
  const right = submitted && q.answers.some((a) => a.trim() && (q.caseSensitive ? a.trim() : a.trim().toLowerCase()) === (q.caseSensitive ? String(answer).trim() : String(answer).trim().toLowerCase()));
  const accepted = q.answers.filter((a) => a.trim());
  return (
    <div className="cf-fillin" data-state={submitted ? (right ? "correct" : "incorrect") : undefined}>
      <label htmlFor={id} className="cf-sr">
        {t("yourAnswer")}
      </label>
      <input id={id} className="cf-fillin__input" value={answer as string} disabled={submitted} autoComplete="off" spellCheck={false} placeholder="Type your answer" onChange={(e) => onAnswer(e.target.value)} />
      {submitted && reveal && !right && accepted.length > 0 && (
        <p className="cf-fillin__accepted">
          {t("acceptedAnswer", { n: accepted.length })} <strong>{accepted.join(", ")}</strong>
        </p>
      )}
    </div>
  );
}

function Matching({ q, answer, onAnswer, submitted, reveal, seed }: QuestionInputProps) {
  const uid = useId();
  const t = useT();
  const map = answer as Record<string, string>;
  const mixed = useMemo(() => shuffled(q.pairs, `${seed}:m`), [q.pairs, seed]);
  // One side keeps the author's order, the other is shuffled.
  const [prompts, options] = q.fixedColumn === "matches" ? [mixed, q.pairs] : [q.pairs, mixed];
  return (
    <div className="cf-match" role="group" aria-label={t("matching")}>
      {prompts.map((p, i) => {
        const chosen = map[p.id];
        const ok = chosen && q.pairs.find((x) => x.id === chosen)?.match.trim().toLowerCase() === p.match.trim().toLowerCase();
        const state = submitted ? (ok ? "correct" : "incorrect") : chosen ? "selected" : "idle";
        return (
          <div key={p.id} className="cf-match__row" data-state={state}>
            <label className="cf-match__prompt" htmlFor={`${uid}-${i}`}>
              {p.image && <img src={p.image.src} alt={p.image.alt} className="cf-match__img" />}
              <span><Said text={p.prompt} /></span>
            </label>
            <span className="cf-match__arrow" aria-hidden>
              →
            </span>
            <span className="cf-match__select">
              <select id={`${uid}-${i}`} value={chosen ?? ""} disabled={submitted} onChange={(e) => onAnswer({ ...map, [p.id]: e.target.value })}>
                <option value="" disabled>
                  {t("choose")}
                </option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.match}
                  </option>
                ))}
              </select>
              {submitted && <span className="cf-match__mark" aria-hidden>{ok ? <Check size="1em" strokeWidth={3} /> : <X size="1em" strokeWidth={3} />}</span>}
            </span>
            {submitted && !ok && reveal && <span className="cf-match__answer">{t("answer")} {p.match}</span>}
            {submitted && <span className="cf-sr">{ok ? "correct" : "incorrect"}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Ordering({ q, answer, onAnswer, submitted, reveal }: QuestionInputProps) {
  const order = answer as string[];
  const t = useT();
  const [announce, setAnnounce] = useState("");
  const text = (id: string) => q.sequence.find((s) => s.id === id)?.text ?? "";
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const n = [...order];
    const [x] = n.splice(from, 1);
    n.splice(to, 0, x!);
    onAnswer(n);
    setAnnounce(t("movedTo", { item: text(x!), n: to + 1, total: n.length }));
  };
  return (
    <div className="cf-order">
      <Reorder.Group axis="y" values={order} onReorder={(v) => !submitted && onAnswer(v)} className="cf-order__list" as="ol">
        {order.map((id, i) => (
          <OrderItem key={id} id={id} index={i} count={order.length} label={text(id)} submitted={submitted} correct={q.sequence[i]?.id === id} reveal={reveal} correctIndex={q.sequence.findIndex((s) => s.id === id)} onMove={move} />
        ))}
      </Reorder.Group>
      <p className="cf-sr" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

function OrderItem({ id, index, count, label, submitted, correct, reveal, correctIndex, onMove }: { id: string; index: number; count: number; label: string; submitted: boolean; correct: boolean; reveal: boolean; correctIndex: number; onMove: (from: number, to: number) => void }) {
  const controls = useDragControls();
  const t = useT();
  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls} className="cf-order__item" data-state={submitted ? (correct ? "correct" : "incorrect") : undefined} as="li">
      <span className="cf-order__grip" aria-hidden onPointerDown={(e) => !submitted && controls.start(e)}>
        <GripVertical size="1.1em" />
      </span>
      <span className="cf-order__num" aria-hidden>
        {index + 1}
      </span>
      <span className="cf-order__text">
        <Said text={label} />
        {submitted && !correct && reveal && <span className="cf-order__hint"> {t("belongsAt", { n: correctIndex + 1 })}</span>}
        {submitted && <span className="cf-sr">{correct ? ", correct position" : ", wrong position"}</span>}
      </span>
      {!submitted && (
        <span className="cf-order__btns">
          <button type="button" className="cf-iconbtn" aria-label={t("moveUp", { item: label })} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
            <ArrowUp size="1em" />
          </button>
          <button type="button" className="cf-iconbtn" aria-label={t("moveDown", { item: label })} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
            <ArrowDown size="1em" />
          </button>
        </span>
      )}
    </Reorder.Item>
  );
}

function Hotspot({ q, answer, onAnswer, submitted, reveal, selectedOnly }: QuestionInputProps) {
  const uid = useId();
  const t = useT();
  const multiple = multiHotspot(q);
  const selected = new Set(answer as string[]);
  const regions = q.regions ?? [];
  if (!q.image) return <p>{t("needsImage")}</p>;
  const pick = (id: string) => {
    if (submitted) return;
    if (!multiple) return onAnswer([id]);
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onAnswer([...n]);
  };
  return (
    <fieldset className="cf-hsq" disabled={submitted}>
      <legend className="cf-sr">{t("imageParts")}</legend>
      <div className="cf-hsq__stage">
        <img className="cf-hsq__img" src={q.image.src} alt={q.image.alt} draggable={false} />
        {regions.map((r) => {
          const isSel = selected.has(r.id);
          const state = !submitted || !reveal ? (isSel ? "selected" : "idle") : selectedOnly ? (isSel ? (r.correct ? "correct" : "incorrect") : "idle") : r.correct ? "correct" : isSel ? "incorrect" : "idle";
          return (
            <label key={r.id} className="cf-hsq__region" data-state={state} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}>
              <input type={multiple ? "checkbox" : "radio"} name={`${uid}-h`} className="cf-sr" checked={isSel} onChange={() => pick(r.id)} />
              <span className="cf-sr">
                <Said text={r.label} />
                {submitted && reveal && (r.correct ? " (correct answer)" : isSel ? " (your answer, incorrect)" : "")}
              </span>
              {(isSel || state === "correct") && (
                <span className="cf-hsq__mark" aria-hidden>
                  {state === "incorrect" ? <X size="1em" strokeWidth={3} /> : <Check size="1em" strokeWidth={3} />}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function NumericInput({ q, answer, onAnswer, submitted, reveal }: QuestionInputProps) {
  const id = useId();
  const t = useT();
  const n = numericOf(q);
  const value = answer as string;
  const right = submitted && value !== "" && Math.abs(Number(value) - n.answer) <= n.tolerance + 1e-9;
  const key = `${n.answer}${n.unit ? ` ${n.unit}` : ""}${n.tolerance ? ` (± ${n.tolerance})` : ""}`;
  return (
    <div className="cf-numeric" data-state={submitted ? (right ? "correct" : "incorrect") : undefined}>
      {n.input === "slider" ? (
        <div className="cf-numeric__slider" data-untouched={value === "" || undefined}>
          <label htmlFor={id} className="cf-sr">
            <Said text={n.unit ? t("answerIn", { unit: n.unit }) : t("yourAnswer")} />
          </label>
          <output className="cf-numeric__value" htmlFor={id} aria-live="off">
            {value === "" ? "–" : value}
            {n.unit && <span className="cf-numeric__unit"><Said text={n.unit} /></span>}
          </output>
          <input
            id={id}
            type="range"
            className="cf-numeric__range"
            min={n.min}
            max={n.max}
            step={n.step}
            disabled={submitted}
            value={value === "" ? (n.min + n.max) / 2 : value}
            aria-valuetext={value === "" ? t("notAnswered") : `${value}${n.unit ? ` ${n.unit}` : ""}`}
            onChange={(e) => onAnswer(e.target.value)}
            // A click on the thumb's starting position fires no change event; it's still an answer.
            onPointerUp={(e) => value === "" && onAnswer((e.target as HTMLInputElement).value)}
          />
          <div className="cf-numeric__ends" aria-hidden>
            <span>{n.min}</span>
            <span>{n.max}</span>
          </div>
        </div>
      ) : (
        <div className="cf-numeric__field">
          <label htmlFor={id} className="cf-sr">
            <Said text={n.unit ? t("answerIn", { unit: n.unit }) : t("yourAnswer")} />
          </label>
          <input id={id} className="cf-fillin__input cf-numeric__input" type="number" inputMode="decimal" step="any" value={value} disabled={submitted} autoComplete="off" onChange={(e) => onAnswer(e.target.value)} />
          {n.unit && <span className="cf-numeric__unit"><Said text={n.unit} /></span>}
        </div>
      )}
      {submitted && reveal && !right && (
        <p className="cf-fillin__accepted">
          {t("correctAnswer")} <strong>{key}</strong>
        </p>
      )}
    </div>
  );
}

function Likert({ q, answer, onAnswer, submitted }: QuestionInputProps) {
  const uid = useId();
  const t = useT();
  const s = scaleOf(q);
  const points = Array.from({ length: s.points }, (_, i) => String(i + 1));
  return (
    <fieldset className="cf-likert" disabled={submitted}>
      <legend className="cf-sr">
        {t("ratingRange", { low: s.low, n: s.points, high: s.high })}
      </legend>
      <div className="cf-likert__scale" style={{ "--cf-likert-points": s.points } as CSSProperties}>
        {points.map((v, i) => (
          <label key={v} className="cf-likert__point" data-state={answer === v ? "selected" : "idle"}>
            <input type="radio" className="cf-sr" name={`${uid}-l`} checked={answer === v} onChange={() => onAnswer(v)} />
            <span className="cf-likert__dot" aria-hidden>
              {v}
            </span>
            <span className="cf-sr">{i === 0 ? `${v}, ${s.low}` : i === s.points - 1 ? `${v}, ${s.high}` : v}</span>
          </label>
        ))}
      </div>
      <div className="cf-likert__ends" aria-hidden>
        <span>{s.low}</span>
        <span>{s.high}</span>
      </div>
    </fieldset>
  );
}

function Reflection({ q, answer, onAnswer, submitted }: QuestionInputProps) {
  const id = useId();
  const t = useT();
  const words = wordCount(answer as string);
  const min = q.minWords ?? 0;
  return (
    <div className="cf-reflection">
      <label htmlFor={id} className="cf-sr">
        {t("yourResponse")}
      </label>
      <textarea id={id} className="cf-reflection__input" rows={5} value={answer as string} readOnly={submitted} aria-describedby={`${id}-count`} placeholder={t("writeThoughts")} onChange={(e) => onAnswer(e.target.value)} />
      <p id={`${id}-count`} className="cf-reflection__count" data-short={min > 0 && words < min ? true : undefined}>
        {t("wordCount", { n: words })}
        {min > 0 && t("atLeast", { n: min })}
      </p>
      {submitted && q.sampleAnswer && (
        <div className="cf-reflection__sample" data-surface="subtle">
          <p className="cf-reflection__sample-title">{t("pointsToConsider")}</p>
          <Rich html={q.sampleAnswer} className="cf-prose" />
        </div>
      )}
    </div>
  );
}
