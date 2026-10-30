import type { BlockOf } from "@courseforge/schema";
import { AnimatePresence, motion, useMotionTokens } from "@courseforge/motion";
import { useAnimate } from "motion/react";
import { Check, CircleCheck, CircleX, RotateCcw, X } from "lucide-react";
import { useId, useState } from "react";
import { Frame, Rich, useRuntime, type BlockProps } from "./core.tsx";

type KC = BlockOf<"knowledge-check">;

export function gradeKnowledgeCheck(block: KC, selected: ReadonlySet<string>): boolean {
  const correct = block.content.choices.filter((c) => c.correct).map((c) => c.id);
  return correct.length === selected.size && correct.every((id) => selected.has(id));
}

export function KnowledgeCheckBlock({ block }: BlockProps<KC>) {
  const { kind, question, choices, feedback, allowRetry } = block.content;
  const { tokens, reduced } = useMotionTokens();
  const { markComplete } = useRuntime();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<null | boolean>(null);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const uid = useId();
  const multiple = kind === "multiple";
  const submitted = result !== null;

  const pick = (id: string) => {
    if (submitted) return;
    setSelected((prev) => {
      if (!multiple) return new Set([id]);
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const submit = () => {
    const ok = gradeKnowledgeCheck(block, selected);
    setResult(ok);
    if (!ok && !reduced && scope.current) animate(scope.current, { x: [0, -6, 6, -5, 5, 0] }, { duration: 0.42 });
    markComplete(block.id);
  };
  const retry = () => {
    setResult(null);
    setSelected(new Set());
  };
  const perChoice = choices.filter((c) => selected.has(c.id) && c.feedback);

  return (
    <Frame block={block}>
      <div ref={scope} className="cf-kc" data-surface="raised" data-result={submitted ? (result ? "correct" : "incorrect") : undefined}>
        <p className="cf-kc__eyebrow">{multiple ? "Select all that apply" : "Knowledge check"}</p>
        <Rich html={question} className="cf-kc__question" field={["content", "question"]} />
        <fieldset className="cf-kc__choices" disabled={submitted}>
          <legend className="cf-sr">Answer choices</legend>
          {choices.map((c) => {
            const isSel = selected.has(c.id);
            const state = submitted ? (c.correct ? "correct" : isSel ? "incorrect" : "idle") : isSel ? "selected" : "idle";
            return (
              <label key={c.id} className="cf-choice" data-state={state}>
                <input
                  type={multiple ? "checkbox" : "radio"}
                  name={`${uid}-q`}
                  checked={isSel}
                  onChange={() => pick(c.id)}
                  className="cf-sr"
                />
                <span className="cf-choice__control" data-shape={multiple ? "square" : "round"} aria-hidden>
                  <AnimatePresence initial={false}>
                    {(isSel || (submitted && c.correct)) && (
                      <motion.span
                        className="cf-choice__dot"
                        initial={reduced ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.4, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 500, damping: 28 }}
                      >
                        {submitted ? c.correct ? <Check size="0.8em" strokeWidth={3.2} /> : <X size="0.8em" strokeWidth={3.2} /> : multiple ? <Check size="0.8em" strokeWidth={3.2} /> : null}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                <Rich html={c.text} as="span" className="cf-choice__text" />
                {submitted && (c.correct || isSel) && <span className="cf-sr">{c.correct ? "(correct answer)" : "(your answer, incorrect)"}</span>}
              </label>
            );
          })}
        </fieldset>

        <AnimatePresence initial={false}>
          {submitted && (
            <motion.div
              className="cf-kc__feedback"
              role="status"
              initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto", transition: { duration: tokens.durationBase, ease: tokens.ease } }}
              exit={{ opacity: 0, height: 0, transition: { duration: 0.15 } }}
            >
              <div className="cf-kc__feedback-inner">
                <span className="cf-kc__feedback-icon" aria-hidden>
                  {result ? <CircleCheck size="1.4em" /> : <CircleX size="1.4em" />}
                </span>
                <div>
                  <p className="cf-kc__verdict">{result ? "That's right" : "Not quite"}</p>
                  {(result ? feedback.correct : feedback.incorrect) && <Rich html={(result ? feedback.correct : feedback.incorrect)!} className="cf-prose" />}
                  {perChoice.map((c) => (
                    <Rich key={c.id} html={c.feedback!} className="cf-prose cf-kc__choice-fb" />
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="cf-kc__actions">
          {!submitted ? (
            <button className="cf-btn" onClick={submit} disabled={selected.size === 0}>
              Submit
            </button>
          ) : (
            allowRetry &&
            !result && (
              <button className="cf-btn cf-btn--ghost" onClick={retry}>
                <RotateCcw size="1em" aria-hidden /> Try again
              </button>
            )
          )}
        </div>
      </div>
    </Frame>
  );
}
