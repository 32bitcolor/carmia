import "@carmia/schema/labels/blocks";
import { sentimentFaces, type BlockOf, type SurveyQuestion } from "@carmia/schema";
import { Frown, Laugh, Meh, Smile, Annoyed, Check } from "lucide-react";
import { useContext, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { BlockHeading, Frame, LessonIdContext, Rich, useEditing, useRuntime, useT, type BlockProps, Said } from "./core.tsx";

/** A survey answer: a scale point or sentiment (1–n), a choice id, choice ids, or text. */
type SurveyValue = number | string | string[];

const FACES = [Frown, Annoyed, Meh, Smile, Laugh];
const LIMIT = { short: 300, long: 5000 } as const;

const answered = (v: SurveyValue | undefined) => v !== undefined && (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : true);

/**
 * Rise's Survey block: opinion questions with no right answer. Submitting completes the block, reports each
 * answer (unscored) and, where the course is served by the studio (live packages), records it anonymously.
 */
export function SurveyBlock({ block }: BlockProps<BlockOf<"survey">>) {
  const t = useT();
  const editing = useEditing();
  const { courseId, completed, markComplete, track } = useRuntime();
  // Remember the submission in this browser so a returning learner isn't asked again.
  const key = `cf-survey:${courseId}:${block.id}`;
  const [sent, setSent] = useState(() => {
    try {
      return !editing && localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (sent && !completed.has(block.id)) markComplete(block.id);
  }, [sent]); // eslint-disable-line react-hooks/exhaustive-deps
  const lessonId = useContext(LessonIdContext);
  const { title, intro, questions, submitLabel, thanks } = block.content;
  const [values, setValues] = useState<Record<string, SurveyValue>>({});
  const [tried, setTried] = useState(false);
  const done = !editing && (sent || completed.has(block.id));
  const thanksRef = useRef<HTMLDivElement>(null);
  const missing = questions.filter((q) => q.required && !answered(values[q.id]));

  const submit = () => {
    setTried(true);
    if (missing.length) {
      document.getElementById(`cf-sq-${block.id}-${missing[0]!.id}`)?.focus();
      return;
    }
    track({
      type: "survey",
      blockId: block.id,
      ...(lessonId && { lessonId }),
      responses: questions
        .filter((q) => answered(values[q.id]))
        .map((q) => ({ questionId: q.id, kind: q.kind, prompt: q.prompt.replace(/<[^>]*>/g, "").trim(), value: values[q.id]!, ...(q.choices.length && { choices: q.choices }) })),
    });
    markComplete(block.id);
    setSent(true);
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private mode: the thank-you still shows for this visit */
    }
    requestAnimationFrame(() => thanksRef.current?.focus());
  };

  return (
    <Frame block={block} width="text">
      <div className="cf-survey__card" data-surface="raised">
        <BlockHeading field={["content", "title"]} placeholder="Survey title">
          {title}
        </BlockHeading>
        {(intro || editing) && <Rich html={intro ?? ""} className="cf-survey__intro" field={["content", "intro"]} placeholder="Introduction (optional)" />}
        {done ? (
          <div ref={thanksRef} tabIndex={-1} className="cf-survey__thanks" role="status">
            <Check aria-hidden size="1.2em" />
            <Rich html={thanks} />
          </div>
        ) : (
          <>
            <p className="cf-survey__anon">{t("surveyAnonymous")}</p>
            <ol className="cf-survey__questions">
              {questions.map((q, i) => (
                <li key={q.id} className="cf-survey__q">
                  <Question block={block} q={q} index={i} value={values[q.id]} invalid={tried && q.required && !answered(values[q.id])} onChange={(v) => setValues((s) => ({ ...s, [q.id]: v }))} />
                </li>
              ))}
            </ol>
            {tried && missing.length > 0 && (
              <p className="cf-survey__error" role="alert">
                {t("surveyMissing", { n: missing.length })}
              </p>
            )}
            <button type="button" className="cf-btn cf-survey__submit" onClick={submit} disabled={editing}>
              {submitLabel || t("surveySubmit")}
            </button>
          </>
        )}
      </div>
    </Frame>
  );
}

function Question({ block, q, index, value, invalid, onChange }: { block: BlockOf<"survey">; q: SurveyQuestion; index: number; value?: SurveyValue; invalid: boolean; onChange: (v: SurveyValue) => void }) {
  const t = useT();
  const uid = useId();
  const id = `cf-sq-${block.id}-${q.id}`;
  const promptId = `${uid}-p`;
  const field = ["content", "questions", index, "prompt"] as const;
  const prompt = (
    <div className="cf-survey__prompt" id={promptId}>
      <Rich html={q.prompt} as="span" field={[...field]} placeholder="Question" />
      {q.required && (
        <span className="cf-survey__req">
          <span aria-hidden> *</span>
          <span className="cf-sr"> ({t("surveyRequired")})</span>
        </span>
      )}
    </div>
  );

  if (q.kind === "short" || q.kind === "long") {
    const max = LIMIT[q.kind];
    const text = typeof value === "string" ? value : "";
    const Field = q.kind === "short" ? "input" : "textarea";
    return (
      <>
        <label htmlFor={id} className="cf-survey__label">{prompt}</label>
        <Field
          id={id}
          className="cf-reflection__input cf-survey__text"
          {...(q.kind === "long" ? { rows: 4 } : { type: "text" })}
          maxLength={max}
          value={text}
          aria-required={q.required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={`${uid}-n`}
          onChange={(e: { target: { value: string } }) => onChange(e.target.value)}
        />
        <p id={`${uid}-n`} className="cf-reflection__count">{t("surveyChars", { n: text.length, max })}</p>
      </>
    );
  }

  const faces = q.kind === "sentiment" ? sentimentFaces(q) : [];
  const points = q.kind === "sentiment" ? faces.length : q.kind === "scale" ? q.points : 0;
  const shown = q.kind === "sentiment" && q.labels?.some((l) => l.trim());
  const faceLabel = (i: number) => q.labels?.[i]?.trim() || t(`sentiment${faces[i]}` as "sentiment1");
  return (
    <fieldset className="cf-survey__set" aria-invalid={invalid || undefined}>
      <legend className="cf-survey__label">{prompt}</legend>
      {/* Focus target for "required" errors. */}
      <span id={id} tabIndex={-1} />
      {q.kind === "multi" && <p className="cf-survey__hint">{t("surveySelectAny")}</p>}
      {points > 0 ? (
        <>
          <div className="cf-likert__scale" data-kind={q.kind} style={{ "--cf-likert-points": points } as CSSProperties}>
            {Array.from({ length: points }, (_, i) => {
              const v = i + 1;
              const Face = q.kind === "sentiment" ? FACES[faces[i]! - 1] : undefined;
              const name = q.kind === "sentiment" ? faceLabel(i) : i === 0 && q.lowLabel ? `${v}, ${q.lowLabel}` : i === points - 1 && q.highLabel ? `${v}, ${q.highLabel}` : String(v);
              return (
                <label key={v} className="cf-likert__point" data-state={value === v ? "selected" : "idle"}>
                  <input type="radio" className="cf-sr" name={`${uid}-s`} checked={value === v} onChange={() => onChange(v)} />
                  <span className="cf-likert__dot" aria-hidden>
                    {q.kind === "sentiment" && Face ? <Face size="1.3em" strokeWidth={1.8} /> : v}
                  </span>
                  <span className={shown ? "cf-likert__face-label" : "cf-sr"}><Said text={name} /></span>
                </label>
              );
            })}
          </div>
          {q.kind === "scale" && (q.lowLabel || q.highLabel) && (
            <div className="cf-likert__ends" aria-hidden>
              <span><Said text={q.lowLabel} /></span>
              <span><Said text={q.highLabel} /></span>
            </div>
          )}
        </>
      ) : (
        <div className="cf-survey__choices">
          {q.choices.map((c) => {
            const multi = q.kind === "multi";
            const sel = multi ? Array.isArray(value) && value.includes(c.id) : value === c.id;
            return (
              <label key={c.id} className="cf-choice" data-state={sel ? "selected" : "idle"}>
                <input
                  type={multi ? "checkbox" : "radio"}
                  name={`${uid}-c`}
                  className="cf-sr"
                  checked={sel}
                  onChange={() => onChange(multi ? (sel ? (value as string[]).filter((x) => x !== c.id) : [...(Array.isArray(value) ? value : []), c.id]) : c.id)}
                />
                <span className="cf-choice__control" data-shape={multi ? "square" : "round"} aria-hidden>
                  {sel && <span className="cf-choice__dot" />}
                </span>
                <span className="cf-choice__text"><Said text={c.text} /></span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
