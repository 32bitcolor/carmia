import "@carmia/schema/labels/questions";
import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, motion, useMotionTokens } from "@carmia/motion";
import { useAnimate } from "motion/react";
import { CircleCheck, CircleX, MessageSquareText, RotateCcw } from "lucide-react";
import { useContext, useRef, useState } from "react";
import { Frame, LessonIdContext, MustPassContext, Rich, useRuntime, useT, type BlockProps } from "./core.tsx";
import { ConfidencePicker, promptHint, QuestionInput, QuestionMedia, type Confidence, useFeedbackInView } from "./question-ui.tsx";
import { choiceList, numericRange, correctAnswer, describeAnswer, feedbackFor, itemIds, gradeQuestion, initialAnswer, isAnswered, isScored, questionText, type Answer, type QuestionData } from "./questions.ts";

type KC = BlockOf<"knowledge-check">;

/** Kept for callers of the Phase 1 API. */
export const gradeKnowledgeCheck = (block: KC, selected: ReadonlySet<string>) => gradeQuestion(block.content, [...selected]);

export function KnowledgeCheckBlock({ block }: BlockProps<KC>) {
  const { banks } = useRuntime();
  const t = useT();
  // "Draw from a bank": one random question per visit (fixed for the life of the block).
  const [pick] = useState(() => Math.random());
  const bank = block.content.bankId ? banks.find((b) => b.id === block.content.bankId) : undefined;
  const q: QuestionData | undefined = bank ? bank.questions[Math.floor(pick * bank.questions.length)] : block.content.bankId ? undefined : block.content;
  return (
    <Frame block={block}>
      {q ? (
        <Check key={q.id ?? block.id} q={q} id={q.id ?? block.id} blockId={block.id} allowRetry={block.content.allowRetry} />
      ) : (
        <div className="cf-kc" data-surface="raised">
          <p className="cf-kc__eyebrow">{t("knowledgeCheck")}</p>
          <p>{t("bankEmpty")}</p>
        </div>
      )}
    </Frame>
  );
}

function Check({ q, id, blockId, allowRetry: authorRetry }: { q: QuestionData; id: string; blockId: string; allowRetry: boolean }) {
  const { tokens, reduced } = useMotionTokens();
  const { markComplete, track } = useRuntime();
  const t = useT();
  const lessonId = useContext(LessonIdContext);
  // A Continue gate below needs this answered correctly: a wrong answer doesn't complete it, and
  // the learner can always try again (otherwise they'd be stuck), without being shown the answer.
  const mustPass = useContext(MustPassContext).has(blockId);
  const allowRetry = authorRetry || mustPass;
  const [attempt, setAttempt] = useState(0);
  const seed = `${id}:${attempt}`;
  const [answer, setAnswer] = useState<Answer>(() => initialAnswer(q, seed));
  const [result, setResult] = useState<null | boolean>(null);
  const [confidence, setConfidence] = useState<Confidence>();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const started = useRef(Date.now());
  const submitted = result !== null;
  const actions = useRef<HTMLDivElement>(null);
  useFeedbackInView(submitted, actions);
  const scored = isScored(q);
  const askConfidence = scored && !!q.confidence;

  const submit = () => {
    const ok = gradeQuestion(q, answer);
    setResult(ok);
    if (!ok && !reduced && scope.current) animate(scope.current, { x: [0, -6, 6, -5, 5, 0] }, { duration: 0.42 });
    if (ok || !mustPass || !isScored(q)) markComplete(blockId);
    track({
      type: "answer", source: "knowledge-check", questionId: id, lessonId, blockId, kind: q.kind, answer, correct: ok,
      text: questionText(q), description: describeAnswer(q, answer), correctDescription: describeAnswer(q, correctAnswer(q)),
      choices: choiceList(q), correctAnswer: correctAnswer(q), itemIds: itemIds(q), latencyMs: Date.now() - started.current,
      ...(askConfidence && { confidence }),
      ...(q.kind === "numeric" && { numericRange: numericRange(q) }),
    });
  };
  const retry = () => {
    const next = attempt + 1;
    setAttempt(next);
    setAnswer(initialAnswer(q, `${id}:${next}`));
    setResult(null);
    setConfidence(undefined);
    started.current = Date.now();
  };
  const feedback = submitted ? feedbackFor(q, answer, !!result) : [];
  const verdict = !scored ? t("thanksResponse") : result ? t("thatsRight") : confidence === 3 ? t("notQuiteSure") : t("notQuite");

  return (
    <div ref={scope} className="cf-kc" data-surface="raised" data-result={submitted ? (!scored ? "neutral" : result ? "correct" : "incorrect") : undefined}>
      <p className="cf-kc__eyebrow">{promptHint(q, t)}</p>
      <Rich html={q.question} className="cf-kc__question" field={["content", "question"]} />
      {q.image && q.kind !== "hotspot" && <img className="cf-kc__image" src={q.image.src} alt={q.image.alt} />}
      <QuestionMedia q={q} />
      <QuestionInput q={q} answer={answer} onAnswer={setAnswer} submitted={submitted} reveal={submitted && (result || !allowRetry)} seed={seed} shuffleChoices={false} />
      {askConfidence && <ConfidencePicker value={confidence} onChange={setConfidence} disabled={submitted} />}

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
                {!scored ? <MessageSquareText size="1.4em" /> : result ? <CircleCheck size="1.4em" /> : <CircleX size="1.4em" />}
              </span>
              <div>
                <p className="cf-kc__verdict">{verdict}</p>
                {feedback.map((f, i) => (
                  <Rich key={i} html={f} className="cf-prose cf-kc__choice-fb" />
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div ref={actions} className="cf-kc__actions">
        {!submitted ? (
          <button className="cf-btn" onClick={submit} disabled={!isAnswered(q, answer) || (askConfidence && !confidence)}>
            {t("submit")}
          </button>
        ) : (
          allowRetry &&
          !result &&
          scored && (
            <button className="cf-btn cf-btn--ghost" onClick={retry}>
              <RotateCcw size="1em" aria-hidden /> {t("tryAgain")}
            </button>
          )
        )}
      </div>
    </div>
  );
}
