import "@carmia/schema/labels/questions";
import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, motion, useMotionTokens } from "@carmia/motion";
import { ArrowRight, ArrowUpRight, CircleCheck, CircleX, Play, RotateCcw, X } from "lucide-react";
import { useNoSkip } from "./media-guard.ts";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Frame, LessonIdContext, Rich, useEditing, useRuntime, useStarter, useT, type BlockProps, LinkNote, Said } from "./core.tsx";
import { linkProps } from "./links.ts";
import { promptHint, QuestionInput } from "./question-ui.tsx";
import { choiceList, correctAnswer, describeAnswer, feedbackFor, gradeQuestion, initialAnswer, isAnswered, isScored, itemIds, questionText, type Answer } from "./questions.ts";
import { Transcript } from "./transcript.tsx";

type IV = BlockOf<"interactive-video">;
type VQ = IV["content"]["questions"][number];
type Hotspot = IV["content"]["hotspots"][number];

/**
 * Leaves full screen if this video fills it: the browser then shows only the video, so a question or the choices at
 * the end would stay hidden behind a picture that just stopped. (iPhones have their own full screen for videos.)
 */
function leaveFullScreen(v: HTMLVideoElement) {
  const phone = v as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean; webkitExitFullscreen?: () => void };
  if (document.fullscreenElement === v) void document.exitFullscreen().catch(() => {});
  else if (phone.webkitDisplayingFullscreen) phone.webkitExitFullscreen?.();
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * An uploaded video with chapters, questions that pause playback, hotspots and
 * end-of-video choices. The native controls stay (keyboard, captions, speed,
 * fullscreen); interactions are overlays that take focus and give it back.
 */
export function InteractiveVideoBlock({ block }: BlockProps<IV>) {
  const t = useT();
  const { src, title, poster, captions, transcript, chapters, questions, hotspots, endChoices } = block.content;
  const editing = useEditing();
  const starter = useStarter(block);
  const { tokens, reduced } = useMotionTokens();
  const { markComplete, track, goToLesson, presentation } = useRuntime();
  const lessonId = useContext(LessonIdContext);
  const video = useRef<HTMLVideoElement>(null);
  useNoSkip(video, block.content.preventSkip && !editing && !!src);
  const [time, setTime] = useState(0);
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState<VQ | null>(null);
  const [spot, setSpot] = useState<Hotspot | null>(null);
  const [ended, setEnded] = useState(false);
  const sorted = [...questions].sort((a, b) => a.time - b.time);
  const label = title || t("interactiveVideo");

  // Pause at the first unanswered question the playhead has reached (seeking past one still stops there).
  const onTime = useCallback(() => {
    const v = video.current;
    if (!v) return;
    setTime(v.currentTime);
    if (asking) return;
    const due = sorted.find((q) => !answered[q.id] && v.currentTime >= q.time);
    if (due) {
      v.pause();
      if (v.currentTime > due.time + 0.75) v.currentTime = due.time;
      leaveFullScreen(v);
      setAsking(due);
    }
  }, [asking, answered, sorted]);

  const seek = (t: number, play = true) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    setEnded(false);
    if (play) void v.play().catch(() => {});
  };
  // (Playing a video that has ended would start it over.)
  const resume = () => {
    toVideo();
    if (!video.current?.ended) void video.current?.play().catch(() => {});
  };
  /** The panel that had the keyboard is closing: it goes to the video under it, not back to the top of the page. */
  const toVideo = () => video.current?.focus({ preventScroll: true });
  // A question timed after the end (the video was swapped for a shorter one) is asked now, or the block could never be finished.
  const onEnd = () => {
    const v = video.current;
    setEnded(true);
    const left = sorted.find((q) => !answered[q.id]);
    if (left && !asking) setAsking(left);
    if (v && (left || endChoices.length > 0)) leaveFullScreen(v);
  };

  useEffect(() => {
    if (ended && sorted.every((q) => answered[q.id])) markComplete(block.id);
  }, [ended, answered]); // eslint-disable-line react-hooks/exhaustive-deps

  const chapterAt = [...chapters].sort((a, b) => a.time - b.time).filter((c) => c.time <= time + 0.01).at(-1);
  const visibleSpots = hotspots.filter((h) => time >= h.start && time <= h.end);

  if (!src) {
    return (
      <Frame block={block}>
        <div className="cf-video__frame">
          <div className="cf-video__placeholder">
            {starter ?? <><span>▶</span> {t("videoUnavailable")}</>}
          </div>
        </div>
      </Frame>
    );
  }

  return (
    <Frame block={block} width={block.variant === "wide" ? "wide" : undefined}>
      <figure className="cf-ivideo">
        <div className="cf-ivideo__stage">
          <video
            ref={video}
            controls
            controlsList={presentation.videoSpeed ? undefined : "noplaybackrate"}
            preload="metadata"
            playsInline
            poster={poster?.src}
            aria-label={label}
            onTimeUpdate={onTime}
            onSeeked={onTime}
            onPlay={() => setEnded(false)}
            onEnded={onEnd}
          >
            <source src={src} />
            {captions.filter((c) => c.src).map((c, i) => (
              <track key={c.id} kind="captions" src={c.src} srcLang={c.lang} label={c.label} default={i === 0} />
            ))}
          </video>
          {!asking &&
            !spot &&
            visibleSpots.map((h) => (
              <button
                key={h.id}
                type="button"
                className="cf-ivideo__spot"
                style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%` }}
                aria-label={t("hotspot", { name: h.label })}
                onClick={() => (video.current?.pause(), setSpot(h))}
              >
                <span aria-hidden>+</span>
              </button>
            ))}
          <AnimatePresence>
            {(asking || spot || (ended && endChoices.length > 0)) && (
              <motion.div className="cf-ivideo__overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.1 : tokens.durationBase * 0.6 }}>
                {asking ? (
                  <VideoQuestion
                    key={asking.id}
                    q={asking}
                    onDone={(ok, a, ms) => {
                      track({
                        type: "answer", source: "knowledge-check", questionId: asking.id, lessonId, blockId: block.id, kind: asking.kind, answer: a, correct: ok,
                        text: questionText(asking), description: describeAnswer(asking, a), correctDescription: describeAnswer(asking, correctAnswer(asking)),
                        choices: choiceList(asking), correctAnswer: correctAnswer(asking), itemIds: itemIds(asking), latencyMs: ms,
                      });
                    }}
                    onContinue={() => {
                      setAnswered((m) => ({ ...m, [asking.id]: true }));
                      // At the end nothing is left to play: any other question timed after it follows directly.
                      setAsking((ended && sorted.find((q) => q.id !== asking.id && !answered[q.id])) || null);
                      resume();
                    }}
                    onRewatch={() => {
                      const prev = [...sorted].filter((q) => q.time < asking.time).at(-1);
                      setAsking(null);
                      toVideo();
                      seek(Math.max(prev ? prev.time + 0.8 : 0, asking.time - 15));
                    }}
                  />
                ) : spot ? (
                  <div className="cf-ivideo__panel" data-surface="raised" role="dialog" aria-label={spot.label}>
                    <button type="button" className="cf-iconbtn cf-ivideo__close" aria-label={t("closeAndResume")} onClick={() => (setSpot(null), resume())} autoFocus>
                      <X size="1.1em" />
                    </button>
                    <p className="cf-ivideo__eyebrow">{t("at", { time: clock(time) })}</p>
                    <h3 className="cf-ivideo__title"><Said text={spot.label} /></h3>
                    {spot.body && <Rich html={spot.body} className="cf-prose" />}
                    <button type="button" className="cf-btn" onClick={() => (setSpot(null), resume())}>
                      <Play size="1em" aria-hidden /> {t("resumeVideo")}
                    </button>
                  </div>
                ) : (
                  <div className="cf-ivideo__panel" data-surface="raised" role="dialog" aria-label={t("whatNext")}>
                    <h3 className="cf-ivideo__title">{t("whatNext")}</h3>
                    <div className="cf-ivideo__choices">
                      {endChoices.map((c, i) => {
                        const a = c.action;
                        const to = linkProps(a);
                        if (to)
                          return (
                            <a key={c.id} className="cf-btn cf-btn--ghost" {...to} autoFocus={i === 0}>
                              <Said text={c.label} /> <ArrowUpRight size="1em" aria-hidden />
                              <LinkNote link={to} />
                            </a>
                          );
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className="cf-btn cf-btn--ghost"
                            autoFocus={i === 0}
                            onClick={() => (a.kind === "lesson" ? a.lessonId && goToLesson?.(a.lessonId) : seek(a.time ?? 0))}
                          >
                            <Said text={c.label} /> {a.kind === "seek" ? <RotateCcw size="1em" aria-hidden /> : <ArrowRight size="1em" aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {chapters.length > 0 && (
          <nav className="cf-ivideo__chapters" aria-label={t("chapters")}>
            <ol>
              {[...chapters]
                .sort((a, b) => a.time - b.time)
                .map((c) => (
                  <li key={c.id}>
                    <button type="button" aria-current={chapterAt?.id === c.id ? "true" : undefined} onClick={() => seek(c.time)}>
                      <span className="cf-ivideo__time">{clock(c.time)}</span> <Said text={c.title} />
                    </button>
                  </li>
                ))}
            </ol>
          </nav>
        )}
        {(questions.length > 0 || hotspots.length > 0) && (
          <p className="cf-ivideo__hint">
            {questions.length > 0 && `${t("videoPauses", { n: questions.length })} `}
            {hotspots.length > 0 && t("selectMarkers")}
          </p>
        )}
        <Transcript html={transcript} />
      </figure>
    </Frame>
  );
}

function VideoQuestion({ q, onDone, onContinue, onRewatch }: { q: VQ; onDone: (ok: boolean, a: Answer, ms: number) => void; onContinue: () => void; onRewatch: () => void }) {
  const t = useT();
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer>(() => initialAnswer(q, `${q.id}:0`));
  const [result, setResult] = useState<boolean | null>(null);
  const started = useRef(Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [attempt]);
  const scored = isScored(q);
  const blocked = q.requireCorrect && scored && result === false;
  const feedback = result !== null ? feedbackFor(q, answer, result) : [];
  return (
    <div className="cf-ivideo__panel cf-kc" data-surface="raised" role="dialog" aria-label={t("question")} data-result={result === null ? undefined : !scored ? "neutral" : result ? "correct" : "incorrect"}>
      <p className="cf-kc__eyebrow">{promptHint(q, t)}</p>
      <h3 className="cf-kc__question" tabIndex={-1} ref={heading}>
        <Rich html={q.question} as="span" />
      </h3>
      <QuestionInput q={q} answer={answer} onAnswer={setAnswer} submitted={result !== null} reveal={result !== null && (result || !q.requireCorrect)} seed={`${q.id}:${attempt}`} />
      {result !== null && (
        <div className="cf-kc__feedback" role="status">
          <div className="cf-kc__feedback-inner">
            <span className="cf-kc__feedback-icon" aria-hidden>
              {result || !scored ? <CircleCheck size="1.4em" /> : <CircleX size="1.4em" />}
            </span>
            <div>
              <p className="cf-kc__verdict">{!scored ? t("thanksResponse") : result ? t("thatsRight") : q.requireCorrect ? t("notQuiteRewatch") : t("notQuite")}</p>
              {feedback.map((f, i) => (
                <Rich key={i} html={f} className="cf-prose cf-kc__choice-fb" />
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="cf-kc__actions">
        {result === null ? (
          <button
            className="cf-btn"
            disabled={!isAnswered(q, answer)}
            onClick={() => {
              const ok = gradeQuestion(q, answer);
              setResult(ok);
              onDone(ok, answer, Date.now() - started.current);
            }}
          >
            {t("submit")}
          </button>
        ) : blocked ? (
          <>
            <button
              className="cf-btn"
              onClick={() => {
                setAttempt((n) => n + 1);
                setAnswer(initialAnswer(q, `${q.id}:${attempt + 1}`));
                setResult(null);
                started.current = Date.now();
              }}
            >
              <RotateCcw size="1em" aria-hidden /> {t("tryAgain")}
            </button>
            <button className="cf-btn cf-btn--ghost" onClick={onRewatch}>
              {t("rewatch")}
            </button>
          </>
        ) : (
          <button className="cf-btn" onClick={onContinue}>
            {t("continueVideo")} <Play size="1em" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
