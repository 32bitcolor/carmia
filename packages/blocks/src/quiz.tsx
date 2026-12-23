import "@carmia/schema/labels/questions";
import type { Lesson, Question, QuestionBank, QuizSettings } from "@carmia/schema";
import { AnimatePresence, motion, useMotionTokens } from "@carmia/motion";
import { animate, useAnimate } from "motion/react";
import { ArrowRight, CircleCheck, CircleX, Clock, ListChecks, MessageSquareText, RotateCcw, Trophy } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Rich, useLocale, useRuntime, useT } from "./core.tsx";
import { ConfidencePicker, promptHint, QuestionInput, QuestionMedia, useFeedbackInView, type Confidence } from "./question-ui.tsx";
import { choiceList, numericRange, correctAnswer, describeAnswer, feedbackFor, itemIds, gradeQuestion, initialAnswer, isAnswered, isScored, questionText, shuffled, type Answer } from "./questions.ts";

/** One finished attempt (what the player stores and reports to the LMS). */
export interface QuizAttempt {
  attempt: number;
  /** 0–100, over the scored questions of the full set (a "retry missed" attempt keeps earlier correct answers). */
  score: number;
  passed: boolean;
  /** Scored questions only: likert and reflection questions are neither right nor wrong. */
  correct: number;
  total: number;
  /** Question ids answered correctly (or, if unscored, answered) by the end of this attempt. */
  correctIds: string[];
  /** The question set of this attempt (for "retry missed"). */
  questionIds: string[];
  at: number;
}

/** The full question set for an attempt: inline questions plus random draws from banks. */
export function buildQuizQuestions(quiz: QuizSettings, banks: QuestionBank[], seed: string): Question[] {
  const seen = new Set(quiz.questions.map((q) => q.id));
  const drawn: Question[] = [];
  for (const d of quiz.draws) {
    const pool = (banks.find((b) => b.id === d.bankId)?.questions ?? []).filter((q) => !seen.has(q.id));
    for (const q of shuffled(pool, `${seed}:${d.id}`).slice(0, d.count)) {
      seen.add(q.id);
      drawn.push(q);
    }
  }
  const all = [...quiz.questions, ...drawn];
  return quiz.shuffleQuestions ? shuffled(all, `${seed}:q`) : all;
}

type Stage = { at: "intro" } | { at: "question"; index: number } | { at: "results" } | { at: "review" };

interface QuizViewProps {
  lesson: Lesson;
  attempts: QuizAttempt[];
  onAttempt: (a: QuizAttempt) => void;
  /** Go on to the next lesson. */
  onContinue?: () => void;
}

export function QuizView({ lesson, attempts, onAttempt, onContinue }: QuizViewProps) {
  const quiz = lesson.quiz!;
  const { banks, track } = useRuntime();
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const last = attempts.at(-1);
  const best = attempts.reduce((m, a) => Math.max(m, a.score), 0);
  const passedEver = attempts.some((a) => a.passed);
  const attemptsLeft = quiz.attempts === 0 ? Infinity : quiz.attempts - attempts.length;

  const [stage, setStage] = useState<Stage>({ at: last ? "results" : "intro" } as Stage);
  const [set, setSet] = useState<Question[]>([]);
  const [carried, setCarried] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [graded, setGraded] = useState<Record<string, boolean>>({});
  const [confidence, setConfidence] = useState<Record<string, Confidence>>({});
  const [deadline, setDeadline] = useState<number | null>(null);
  // Extra time (WCAG 2.2.1): the minutes the learner chose before starting (0 = no limit), kept for later attempts.
  const moreTime = quiz.timeLimit > 0 && quiz.moreTime !== false;
  const [chosen, setChosen] = useState<number | null>(null);
  const minutes = moreTime && chosen !== null ? chosen : quiz.timeLimit;
  /** Minutes this attempt has altogether, with any added on the way. */
  const [allowed, setAllowed] = useState(0);
  const [added, setAdded] = useState(0);
  const [ranOut, setRanOut] = useState(false);
  // Rise's quiz answer colors, solved for contrast against the question card (text needs 4.5:1).
  const root = useRef<HTMLElement>(null);
  const [answerColors, setAnswerColors] = useState<Record<string, string> | null>(null);
  const wantCorrect = quiz.colors?.correct;
  const wantIncorrect = quiz.colors?.incorrect;
  useEffect(() => {
    if (!wantCorrect && !wantIncorrect) return void setAnswerColors(null);
    let live = true;
    void import("@carmia/design").then(({ solve }) => {
      const card = root.current?.querySelector(".cf-quiz__card") ?? root.current;
      if (!live || !card) return;
      const css = getComputedStyle(card);
      const bg = css.getPropertyValue("--cf-bg").trim() || "#ffffff";
      // Both are always set (the theme's own color for the one not chosen), so the CSS needs no fallback.
      setAnswerColors({
        "--cf-quiz-correct": wantCorrect ? solve(wantCorrect, bg, 4.5).hex : css.getPropertyValue("--cf-success").trim(),
        "--cf-quiz-incorrect": wantIncorrect ? solve(wantIncorrect, bg, 4.5).hex : css.getPropertyValue("--cf-danger").trim(),
      });
    });
    return () => {
      live = false;
    };
  }, [wantCorrect, wantIncorrect, stage.at]);
  // Learners can hide the timer (Rise's "Hide" on the time chip); it stays hidden for the attempt.
  const [timerHidden, setTimerHidden] = useState(false);
  const shownAt = useRef(Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const attemptNo = attempts.length + 1;
  const seed = `${lesson.id}:${attemptNo}`;

  const [ask, setAsk] = useState<Question[]>([]);

  const start = () => {
    interacted.current = true;
    timedOut.current = false;
    // "Retry missed": the same set as last time, asking only what was wrong; correct answers carry over.
    const prior = quiz.retryMissedOnly && last && !last.passed ? (last.questionIds.map((id) => findQuestion(quiz, banks, id)).filter(Boolean) as Question[]) : [];
    const keep = prior.length ? last!.correctIds.filter((id) => prior.some((q) => q.id === id)) : [];
    const retry = prior.filter((q) => !keep.includes(q.id));
    const full = retry.length ? prior : buildQuizQuestions(quiz, banks, seed);
    const toAsk = retry.length ? retry : full;
    setSet(full);
    setCarried(retry.length ? keep : []);
    setAsk(toAsk);
    setAnswers(Object.fromEntries(toAsk.map((q) => [q.id, initialAnswer(q, `${seed}:${q.id}`)])));
    setGraded({});
    setConfidence({});
    setNow(Date.now());
    setDeadline(minutes ? Date.now() + minutes * 60_000 : null);
    setAllowed(minutes);
    setAdded(0);
    setRanOut(false);
    setStage({ at: "question", index: 0 });
  };

  useEffect(() => {
    shownAt.current = Date.now();
  }, [stage]);
  // Each new screen moves focus to its heading (once the learner has started; never on page load).
  const interacted = useRef(false);
  const focusRef = useCallback((el: HTMLHeadingElement | null) => {
    heading.current = el;
    if (el && interacted.current) el.focus({ preventScroll: true });
  }, []);

  const finish = useCallback(
    (finalGraded: Record<string, boolean>) => {
      const correctIds = [...carried, ...Object.entries(finalGraded).filter(([, ok]) => ok).map(([id]) => id)];
      const points = (q: Question) => q.points ?? 1;
      const scored = set.filter(isScored);
      const totalPts = scored.reduce((s, q) => s + points(q), 0);
      const got = scored.filter((q) => correctIds.includes(q.id)).reduce((s, q) => s + points(q), 0);
      // A quiz of only unscored questions (a survey) is complete, and passed, once answered.
      const score = totalPts ? Math.round((got / totalPts) * 100) : 100;
      const correct = scored.filter((q) => correctIds.includes(q.id)).length;
      const a: QuizAttempt = { attempt: attemptNo, score, passed: score >= quiz.passingScore, correct, total: scored.length, correctIds, questionIds: set.map((q) => q.id), at: Date.now() };
      onAttempt(a);
      track({ type: "quiz", lessonId: lesson.id, score, passed: a.passed, attempt: attemptNo, correct: a.correct, total: a.total });
      setDeadline(null);
      setStage({ at: "results" });
    },
    [attemptNo, carried, lesson.id, onAttempt, quiz.passingScore, set, track],
  );

  const grade = (q: Question) => {
    const ok = gradeQuestion(q, answers[q.id]);
    track({
      type: "answer", source: "quiz", questionId: q.id, lessonId: lesson.id, kind: q.kind, answer: answers[q.id]!, correct: ok,
      text: questionText(q), description: describeAnswer(q, answers[q.id]), correctDescription: describeAnswer(q, correctAnswer(q)),
      choices: choiceList(q), correctAnswer: correctAnswer(q), itemIds: itemIds(q), latencyMs: Date.now() - shownAt.current,
      ...(isScored(q) && q.confidence && confidence[q.id] && { confidence: confidence[q.id] }),
      ...(q.kind === "numeric" && { numericRange: numericRange(q) }),
    });
    return ok;
  };

  // Time limit: when it runs out, unanswered questions count as wrong.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  const timedOut = useRef(false);
  useEffect(() => {
    if (deadline && now >= deadline && stage.at === "question" && !timedOut.current) {
      timedOut.current = true;
      setRanOut(true);
      const g = { ...graded };
      for (const q of ask) if (!(q.id in g)) g[q.id] = isAnswered(q, answers[q.id]) ? grade(q) : false;
      finish(g);
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  // Said once as time runs low, whether or not the timer is on show, with a way to go on.
  const warnAt = Math.min(60, allowed * 30);
  const nearlyUp = stage.at === "question" && deadline !== null && deadline - now <= warnAt * 1000 && deadline > now;
  const extra = Math.max(1, Math.round(quiz.timeLimit / 4));
  const addTime = () => {
    setDeadline((d) => d && d + extra * 60_000);
    setAllowed((m) => m + extra);
    setAdded((n) => n + 1);
    // The button goes away: carry on from the question.
    heading.current?.focus({ preventScroll: true });
  };

  // Questions arrive from the side the text reads towards.
  const sign = useLocale().dir === "rtl" ? -1 : 1;
  const slide = {
    initial: reduced ? { opacity: 0 } : { opacity: 0, x: sign * tokens.distance * 1.5 },
    animate: { opacity: 1, x: 0, transition: { duration: tokens.durationBase, ease: tokens.ease } },
    exit: reduced ? { opacity: 0 } : { opacity: 0, x: -sign * tokens.distance * 1.5, transition: { duration: tokens.durationBase * 0.6, ease: tokens.ease } },
  };

  return (
    <section ref={root} className="cf-quiz" aria-label={t("quiz")} data-surface="page" data-answer-colors={answerColors ? "" : undefined} style={answerColors ?? undefined}>
      <div className="cf-quiz__inner">
        <AnimatePresence mode="wait" initial={false}>
          {stage.at === "intro" && (
            <motion.div key="intro" className="cf-quiz__card cf-quiz__intro" data-surface="raised" {...slide}>
              <span className="cf-quiz__badge" aria-hidden>
                <ListChecks size="1.5em" />
              </span>
              <h2 className="cf-quiz__title">{t("quizReady")}</h2>
              <ul className="cf-quiz__facts">
                <li>
                  <Numbers text={t("questionCount", { n: questionCount(quiz, banks) })} />
                </li>
                <li>
                  <Numbers text={t("toPass", { n: quiz.passingScore })} />
                </li>
                {quiz.timeLimit > 0 && (
                  <li>
                    <Numbers text={minutes ? t("timeLimit", { n: minutes }) : t("noTimeLimit")} />
                  </li>
                )}
                <li>{quiz.attempts === 0 ? t("unlimitedAttempts") : t("attemptsAllowed", { n: quiz.attempts })}</li>
                {(quiz.skipLessons?.length ?? 0) > 0 && (
                  <li>
                    <Numbers text={t("passToSkip", { n: quiz.skipLessons.length })} />
                  </li>
                )}
              </ul>
              {moreTime && <TimeChoice limit={quiz.timeLimit} value={minutes} onChange={setChosen} />}
              <button className="cf-btn cf-btn--start" onClick={start} disabled={questionCount(quiz, banks) === 0}>
                {t("startQuiz")} <ArrowRight size="1.1em" aria-hidden className="cf-btn__arrow" />
              </button>
            </motion.div>
          )}

          {stage.at === "question" && ask[stage.index] && (
            <QuestionStep
              key={ask[stage.index]!.id}
              q={ask[stage.index]!}
              index={stage.index}
              count={ask.length}
              answer={answers[ask[stage.index]!.id]!}
              onAnswer={(a) => setAnswers((m) => ({ ...m, [ask[stage.index]!.id]: a }))}
              confidence={confidence[ask[stage.index]!.id]}
              onConfidence={(c) => setConfidence((m) => ({ ...m, [ask[stage.index]!.id]: c }))}
              result={graded[ask[stage.index]!.id]}
              showFeedback={quiz.feedback === "each"}
              shuffleChoices={quiz.shuffleAnswers}
              seed={`${seed}:${ask[stage.index]!.id}`}
              timer={deadline ? { remaining: Math.max(0, deadline - now), total: allowed * 60_000, display: quiz.timerDisplay ?? "remaining", hidden: timerHidden } : null}
              onToggleTimer={() => setTimerHidden((h) => !h)}
              answerReveal={quiz.answerReveal ?? "all"}
              heading={focusRef}
              motionProps={slide}
              onSubmit={() => {
                const q = ask[stage.index]!;
                const ok = grade(q);
                const g = { ...graded, [q.id]: ok };
                setGraded(g);
                if (quiz.feedback !== "each") stage.index + 1 < ask.length ? setStage({ at: "question", index: stage.index + 1 }) : finish(g);
              }}
              onNext={() => (stage.index + 1 < ask.length ? setStage({ at: "question", index: stage.index + 1 }) : finish(graded))}
              last={stage.index === ask.length - 1}
            />
          )}

          {stage.at === "results" && last && (
            <Results
              key={`results-${last.attempt}`}
              attempt={last}
              passingScore={quiz.passingScore}
              ranOut={ranOut}
              best={best}
              heading={focusRef}
              motionProps={slide}
              canRetry={attemptsLeft > 0 && !(last.passed && quiz.attempts > 0)}
              retryLabel={quiz.retryMissedOnly && !last.passed ? t("retryMissed", { n: last.total - last.correct }) : t("retakeQuiz")}
              attemptsLeft={attemptsLeft}
              // "Standard next lesson": the lesson footer continues; "Continue button": this does.
              canContinue={quiz.continueStyle === "button" && (!quiz.requirePass || passedEver)}
              canReview={set.length > 0 && quiz.reveal !== "never"}
              onRetry={start}
              onReview={() => ((interacted.current = true), setStage({ at: "review" }))}
              onContinue={onContinue}
            />
          )}

          {stage.at === "review" && (
            <motion.div key="review" className="cf-quiz__review" {...slide}>
              <h2 className="cf-quiz__title" tabIndex={-1} ref={focusRef}>
                {t("yourAnswers")}
              </h2>
              {set.map((q, i) => {
                const ok = carried.includes(q.id) || graded[q.id];
                const reveal = quiz.reveal === "always" || (quiz.reveal === "after-pass" && passedEver);
                const scored = isScored(q);
                const sureButWrong = scored && !ok && confidence[q.id] === 3;
                return (
                  <div key={q.id} className="cf-quiz__card cf-quiz__review-item" data-surface="raised" data-result={!scored ? "neutral" : ok ? "correct" : "incorrect"}>
                    <p className="cf-quiz__progress-label">
                      {t("questionNumber", { n: i + 1 })} · {!scored ? t("yourResponse") : ok ? t("correct") : t("incorrect")}
                      {confidence[q.id] && scored && <> · {t("youWere", { confidence: t(CONFIDENCE_LABEL[confidence[q.id]!]).toLocaleLowerCase() })}</>}
                    </p>
                    {sureButWrong && <p className="cf-quiz__flag">{t("certainButWrong")}</p>}
                    <Rich html={q.question} className="cf-kc__question" />
                    {answers[q.id] !== undefined ? (
                      <QuestionInput q={q} answer={answers[q.id]!} onAnswer={() => {}} submitted reveal={reveal} seed={`${seed}:${q.id}`} shuffleChoices={quiz.shuffleAnswers} />
                    ) : (
                      <p className="cf-quiz__carried">{t("correctEarlier")}</p>
                    )}
                  </div>
                );
              })}
              <button className="cf-btn cf-btn--ghost" onClick={() => setStage({ at: "results" })}>
                {t("backToResults")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Always here, so a screen reader hears what's put into them. After the question: the warning mustn't push the answers away from under a click. */}
        <div role="alert" className="cf-quiz__alert">
          {nearlyUp && (
            <div className="cf-quiz__card cf-quiz__time" data-surface="raised">
              <p>
                <Clock size="1.1em" aria-hidden /> {t("timeNearlyUp", { n: warnAt })}
              </p>
              {moreTime && (
                <button type="button" className="cf-btn" onClick={addTime}>
                  {t("addMinutes", { n: extra })}
                </button>
              )}
            </div>
          )}
        </div>
        <p role="status" className="cf-sr">
          {stage.at === "question" && added > 0 && !nearlyUp && <span key={added}>{t("minutesAdded", { n: extra })}</span>}
        </p>
      </div>
    </section>
  );
}

/** Before a timed quiz: the author's limit, more, or none. Folded away, so it's there for who needs it. */
function TimeChoice({ limit, value, onChange }: { limit: number; value: number; onChange: (minutes: number) => void }) {
  const t = useT();
  const name = useId();
  const options = [...new Set([limit, Math.ceil(limit * 1.5), limit * 2]), 0];
  return (
    <details className="cf-quiz__moretime">
      <summary>{t("needMoreTime")}</summary>
      <fieldset>
        <legend>{t("chooseTime")}</legend>
        {options.map((n) => (
          <label key={n}>
            <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} />
            <span>{n ? t("timeMinutes", { n }) : t("noTimeLimit")}</span>
          </label>
        ))}
      </fieldset>
    </details>
  );
}

const CONFIDENCE_LABEL = { 1: "guessing", 2: "fairlySure", 3: "certain" } as const;

/** Labels with numbers in them ("10 questions"): the numbers in bold. */
function Numbers({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\p{Nd}+(?:[.,\u066B\u066C\u00A0\u202F]\p{Nd}+)*\s?%?)/u).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
    </>
  );
}

function findQuestion(quiz: QuizSettings, banks: QuestionBank[], id: string): Question | undefined {
  return quiz.questions.find((q) => q.id === id) ?? banks.flatMap((b) => b.questions).find((q) => q.id === id);
}

function questionCount(quiz: QuizSettings, banks: QuestionBank[]) {
  return quiz.questions.length + quiz.draws.reduce((s, d) => s + Math.min(d.count, banks.find((b) => b.id === d.bankId)?.questions.length ?? 0), 0);
}

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

function QuestionStep(p: {
  q: Question;
  index: number;
  count: number;
  answer: Answer;
  onAnswer: (a: Answer) => void;
  confidence: Confidence | undefined;
  onConfidence: (c: Confidence) => void;
  result: boolean | undefined;
  showFeedback: boolean;
  shuffleChoices: boolean;
  seed: string;
  timer: { remaining: number; total: number; display: "remaining" | "elapsed" | "elapsed-total" | "hidden"; hidden: boolean } | null;
  onToggleTimer: () => void;
  answerReveal: "all" | "selected" | "none";
  heading: (el: HTMLHeadingElement | null) => void;
  motionProps: object;
  onSubmit: () => void;
  onNext: () => void;
  last: boolean;
}) {
  const { q, result } = p;
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const [scope, shake] = useAnimate<HTMLDivElement>();
  const submitted = result !== undefined;
  const actions = useRef<HTMLDivElement>(null);
  useFeedbackInView(submitted && p.showFeedback, actions);
  useEffect(() => {
    if (submitted && !result && !reduced && scope.current && p.showFeedback) shake(scope.current, { x: [0, -6, 6, -5, 5, 0] }, { duration: 0.42 });
  }, [submitted]); // eslint-disable-line react-hooks/exhaustive-deps
  const scored = isScored(q);
  const askConfidence = scored && !!q.confidence;
  const feedback = submitted ? feedbackFor(q, p.answer, result) : [];
  const timer = p.timer && p.timer.display !== "hidden" ? p.timer : null;
  const elapsed = timer ? timer.total - timer.remaining : 0;
  const timeText = !timer ? "" : timer.display === "elapsed" ? mmss(elapsed) : timer.display === "elapsed-total" ? `${mmss(elapsed)} / ${mmss(timer.total)}` : mmss(timer.remaining);
  const timeLabel = !timer ? "" : timer.display === "elapsed" ? t("timeElapsed", { time: mmss(elapsed) }) : timer.display === "elapsed-total" ? t("timeElapsedOf", { time: mmss(elapsed), total: mmss(timer.total) }) : t("timeLeft", { time: mmss(timer.remaining) });
  return (
    <motion.div {...p.motionProps}>
      <div className="cf-quiz__top">
        <p className="cf-quiz__progress-label">
          {t("questionOf", { n: p.index + 1, total: p.count })}
        </p>
        {timer && (
          <p className="cf-quiz__timer" data-low={timer.remaining < 60_000 || undefined} data-hidden={timer.hidden || undefined}>
            {timer.hidden ? (
              <button type="button" className="cf-quiz__timer-toggle" onClick={p.onToggleTimer}>
                <Clock size="1em" aria-hidden /> {t("showTimer")}
              </button>
            ) : (
              <>
                <span aria-label={timeLabel}>
                  <Clock size="1em" aria-hidden /> {timeText}
                </span>
                <button type="button" className="cf-quiz__timer-toggle" onClick={p.onToggleTimer}>
                  {t("hideTimer")}
                </button>
              </>
            )}
          </p>
        )}
      </div>
      <div className="cf-quiz__bar" aria-hidden>
        <motion.span initial={false} animate={{ scaleX: (p.index + (submitted ? 1 : 0)) / p.count }} transition={{ type: "spring", stiffness: 140, damping: 24 }} />
      </div>
      <div ref={scope} className="cf-quiz__card cf-kc" data-surface="raised" data-result={submitted && p.showFeedback ? (!scored ? "neutral" : result ? "correct" : "incorrect") : undefined}>
        <p className="cf-kc__eyebrow">{promptHint(q, t)}</p>
        <h2 className="cf-kc__question" tabIndex={-1} ref={p.heading}>
          <Rich html={q.question} as="span" />
        </h2>
        {q.image && q.kind !== "hotspot" && <img className="cf-kc__image" src={q.image.src} alt={q.image.alt} />}
        <QuestionMedia q={q} />
        <QuestionInput q={q} answer={p.answer} onAnswer={p.onAnswer} submitted={submitted} reveal={submitted && p.showFeedback && p.answerReveal !== "none"} selectedOnly={p.answerReveal === "selected"} seed={p.seed} shuffleChoices={p.shuffleChoices} />
        {askConfidence && <ConfidencePicker value={p.confidence} onChange={p.onConfidence} disabled={submitted} />}
        <AnimatePresence initial={false}>
          {submitted && p.showFeedback && (
            <motion.div className="cf-kc__feedback" role="status" initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto", transition: { duration: tokens.durationBase, ease: tokens.ease } }}>
              <div className="cf-kc__feedback-inner">
                <span className="cf-kc__feedback-icon" aria-hidden>
                  {!scored ? <MessageSquareText size="1.4em" /> : result ? <CircleCheck size="1.4em" /> : <CircleX size="1.4em" />}
                </span>
                <div>
                  <p className="cf-kc__verdict">{!scored ? t("responseSaved") : result ? t("correct") : t("incorrect")}</p>
                  {feedback.map((f, i) => (
                    <Rich key={i} html={f} className="cf-prose cf-kc__choice-fb" />
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={actions} className="cf-kc__actions">
          {!submitted || !p.showFeedback ? (
            <button className="cf-btn" onClick={p.onSubmit} disabled={!isAnswered(q, p.answer) || submitted || (askConfidence && !p.confidence)}>
              {p.showFeedback ? t("submit") : p.last ? t("finishQuiz") : t("nextQuestion")}
            </button>
          ) : (
            <button className="cf-btn" onClick={p.onNext}>
              {p.last ? t("seeResults") : t("nextQuestion")} <ArrowRight size="1em" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function ScoreRing({ score, passingScore, passed }: { score: number; passingScore: number; passed: boolean }) {
  const { reduced } = useMotionTokens();
  const num = useRef<HTMLSpanElement>(null);
  const r = 52;
  const c = 2 * Math.PI * r;
  useEffect(() => {
    if (!num.current) return;
    if (reduced) return void (num.current.textContent = `${score}`);
    const ctl = animate(0, score, { duration: 1.1, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => num.current && (num.current.textContent = `${Math.round(v)}`) });
    return () => ctl.stop();
  }, [score, reduced]);
  return (
    <div className="cf-score" data-passed={passed || undefined}>
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle cx="60" cy="60" r={r} className="cf-score__track" />
        <circle cx="60" cy="60" r={r} className="cf-score__pass" strokeDasharray={`2 ${c}`} strokeDashoffset={-c * (passingScore / 100) + 1} />
        <motion.circle
          cx="60"
          cy="60"
          r={r}
          className="cf-score__fill"
          strokeDasharray={c}
          initial={{ strokeDashoffset: reduced ? c * (1 - score / 100) : c }}
          animate={{ strokeDashoffset: c * (1 - score / 100) }}
          transition={{ duration: reduced ? 0 : 1.1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <span className="cf-score__value">
        <span ref={num}>{score}</span>
        <small>%</small>
      </span>
    </div>
  );
}

function Results(p: {
  attempt: QuizAttempt;
  passingScore: number;
  /** The time limit ended it. */
  ranOut: boolean;
  best: number;
  heading: (el: HTMLHeadingElement | null) => void;
  motionProps: object;
  canRetry: boolean;
  retryLabel: string;
  attemptsLeft: number;
  canContinue: boolean;
  canReview: boolean;
  onRetry: () => void;
  onReview: () => void;
  onContinue?: () => void;
}) {
  const a = p.attempt;
  const t = useT();
  return (
    <motion.div className="cf-quiz__card cf-quiz__results" data-surface="raised" data-passed={a.passed || undefined} {...p.motionProps}>
      {a.total > 0 && <ScoreRing score={a.score} passingScore={p.passingScore} passed={a.passed} />}
      <h2 className="cf-quiz__title" tabIndex={-1} ref={p.heading}>
        {a.total === 0 ? (
          t("thanksResponses")
        ) : a.passed ? (
          <>
            <Trophy size="0.9em" aria-hidden className="cf-quiz__trophy" /> {t("passed")}
          </>
        ) : (
          t("notThereYet")
        )}
      </h2>
      {p.ranOut && <p className="cf-quiz__ranout">{t("timeRanOut")}</p>}
      <p className="cf-quiz__summary" role="status">
        {a.total === 0 ? (
          t("responsesSaved")
        ) : (
          <>
            {t("scored", { score: a.score, correct: a.correct, total: a.total })} {a.passed ? "" : t("needToPass", { n: p.passingScore })}
            {p.best > a.score ? ` ${t("bestScore", { n: p.best })}` : ""}
          </>
        )}
      </p>
      {Number.isFinite(p.attemptsLeft) && !a.passed && <p className="cf-quiz__attempts">{t("attemptsLeft", { n: p.attemptsLeft })}</p>}
      <div className="cf-quiz__actions">
        {p.canContinue && p.onContinue && (
          <button className="cf-btn" onClick={p.onContinue}>
            {t("continue")} <ArrowRight size="1em" aria-hidden />
          </button>
        )}
        {p.canRetry && (
          <button className={p.canContinue ? "cf-btn cf-btn--ghost" : "cf-btn"} onClick={p.onRetry}>
            <RotateCcw size="1em" aria-hidden /> {p.retryLabel}
          </button>
        )}
        {p.canReview && (
          <button className="cf-btn cf-btn--ghost" onClick={p.onReview}>
            {t("reviewAnswers")}
          </button>
        )}
      </div>
    </motion.div>
  );
}
