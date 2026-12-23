"use client";

import { isScoredKind, type QuestionKind } from "@carmia/schema";
import { ArrowDownUp, Check, CheckSquare, CircleDot, Crosshair, Hash, Link2, MessageSquareText, SlidersHorizontal, TextCursorInput } from "lucide-react";
import type { ReactNode } from "react";
import type { Path } from "../../SchemaForm";
import { ColorInput, StringList, useAt } from "../extras";
import { AutoAt, ImagePicker, ItemList, More, newId, NumberInput, plain, RichInput, Section, Seg, Select, Switch, TextInput, useField, usePanel } from "../kit";

const KINDS: { id: QuestionKind; label: string; icon: ReactNode }[] = [
  { id: "single", label: "One answer", icon: <CircleDot size={16} /> },
  { id: "multiple", label: "Several answers", icon: <CheckSquare size={16} /> },
  { id: "fill-in", label: "Fill in the blank", icon: <TextCursorInput size={16} /> },
  { id: "matching", label: "Matching", icon: <Link2 size={16} /> },
  { id: "ordering", label: "Put in order", icon: <ArrowDownUp size={16} /> },
  { id: "hotspot", label: "Click the picture", icon: <Crosshair size={16} /> },
  { id: "numeric", label: "A number", icon: <Hash size={16} /> },
  { id: "likert", label: "Rating scale", icon: <SlidersHorizontal size={16} /> },
  { id: "reflection", label: "Reflection", icon: <MessageSquareText size={16} /> },
];

/** Question type as a grid of tiles: what learners will do. */
function KindPicker({ value, onChange }: { value: QuestionKind; onChange: (k: QuestionKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Question type" className="grid grid-cols-3 gap-1.5">
      {KINDS.map((k) => (
        <button
          key={k.id}
          type="button"
          role="radio"
          aria-checked={value === k.id}
          onClick={() => onChange(k.id)}
          className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-center text-[11.5px] leading-tight font-semibold transition ${value === k.id ? "border-accent bg-accent/5 text-accent ring-1 ring-accent/30" : "border-line text-ink-2 hover:border-ink-3"}`}
        >
          {k.icon}
          {k.label}
        </button>
      ))}
    </div>
  );
}

type Choice = { id: string; text: string; correct: boolean; feedback?: string };
type Pair = { id: string; prompt: string; match: string; image?: { src?: string } };
type Seq = { id: string; text: string };
interface Q {
  kind: QuestionKind;
  question: string;
  choices: Choice[];
  caseSensitive?: boolean;
  numeric: { answer: number; tolerance: number; input: "field" | "slider"; min: number; max: number; step: number; unit: string };
  scale: { points: number; low: string; high: string };
  sampleAnswer?: string;
  minWords?: number;
  confidence?: boolean;
  feedbackMode?: "correctness" | "any" | "choice";
  feedback?: { correct?: string; incorrect?: string; any?: string };
}

/** Which side of a matching question is shuffled. */
function MatchingOrder({ at }: { at: (string | number)[] }) {
  const { ops } = usePanel();
  const fixed = useAt<"prompts" | "matches" | undefined>([...at, "fixedColumn"]) ?? "prompts";
  return <Seg label="Shuffle" value={fixed} onChange={(v) => ops.set([...at, "fixedColumn"], v)} options={[{ id: "prompts", label: "The matches" }, { id: "matches", label: "The prompts" }]} hint="The other side keeps your order." />;
}

/**
 * Edits one question wherever it lives: `at` is its path inside content ([] for a knowledge check,
 * ["questions", 2] for an interactive video's third question).
 */
export function QuestionEditor({ at, title = "Question" }: { at: Path; title?: string }) {
  const { ops } = usePanel();
  const base: Path = ["content", ...at];
  const q = useAt<Q>(base) ?? ({} as Q);
  const set = (k: Path, v: unknown) => ops.set([...base, ...k], v);
  const kind = q.kind ?? "single";
  const scored = isScoredKind(kind);
  const mode = q.feedbackMode ?? "correctness";
  return (
    <>
      <Section title={title}>
        <KindPicker value={kind} onChange={(k) => set(["kind"], k)} />
        <RichInput label="Question" value={q.question} onChange={(h) => set(["question"], h ?? "")} placeholder="What do you want learners to answer?" />
        <ImagePicker label="Picture" path={[...base, "image"]} optional={kind !== "hotspot"} hint={kind === "hotspot" ? "Learners click the right part of this picture." : undefined} />
        <More label="Video or audio">
          <AutoAt at={[...at, "video"]} />
          <AutoAt at={[...at, "narration"]} />
        </More>
      </Section>

      <Section title={ANSWER_TITLE[kind]}>
        {(kind === "single" || kind === "multiple") && (
          <ItemList<Choice>
            label="Choices"
            at={[...at, "choices"]}
            noun="choice"
            min={2}
            max={8}
            make={() => ({ id: newId(), text: "", correct: false })}
            describe={(c) => ({ title: plain(c.text), subtitle: c.correct ? "Correct" : undefined })}
            accessory={(c, i) => (
              <button
                type="button"
                role={kind === "single" ? "radio" : "checkbox"}
                aria-checked={c.correct}
                aria-label={`Choice ${i + 1} is correct`}
                title="Correct answer"
                className={`grid size-7 shrink-0 place-items-center rounded-full border transition ${c.correct ? "border-emerald-600 bg-emerald-600 text-white" : "border-line text-transparent hover:border-emerald-600 hover:text-emerald-600"}`}
                onClick={() => {
                  if (kind === "single") q.choices.forEach((x, j) => x.correct !== (j === i) && set(["choices", j, "correct"], j === i));
                  else set(["choices", i, "correct"], !c.correct);
                }}
              >
                <Check size={14} strokeWidth={3} />
              </button>
            )}
          >
            {(c, _i, path) => (
              <>
                <RichInput label="Choice" value={c.text} onChange={(h) => ops.set([...path, "text"], h ?? "")} />
                <RichInput label="Feedback for this choice" value={c.feedback} onChange={(h) => ops.set([...path, "feedback"], h)} placeholder="Optional: shown when it's picked" />
              </>
            )}
          </ItemList>
        )}
        {(kind === "single" || kind === "multiple") && <p className="text-[11.5px] text-ink-3">Tick the {kind === "single" ? "correct choice" : "correct choices"}. Learners see the choices in this order.</p>}

        {kind === "fill-in" && (
          <>
            <StringList label="Accepted answers" path={[...base, "answers"]} noun="answer" min={1} max={20} placeholder="An answer you'll accept" hint="Spelling variants and synonyms each count as correct." />
            <Switch label="Match upper and lower case" on={!!q.caseSensitive} onChange={(v) => set(["caseSensitive"], v)} />
          </>
        )}

        {kind === "matching" && (
          <ItemList<Pair> label="Pairs" at={[...at, "pairs"]} noun="pair" min={2} max={10} make={() => ({ id: newId(), prompt: "", match: "" })} describe={(p) => ({ title: p.prompt, subtitle: p.match ? `→ ${p.match}` : undefined, thumb: p.image?.src })}>
            {(p, _i, path) => (
              <>
                <TextInput label="Prompt" value={p.prompt} onChange={(v) => ops.set([...path, "prompt"], v ?? "")} />
                <ImagePicker label="Picture for the prompt" path={[...path, "image"]} optional aspect="4 / 3" />
                <TextInput label="Its match" value={p.match} onChange={(v) => ops.set([...path, "match"], v ?? "")} />
              </>
            )}
          </ItemList>
        )}
        {kind === "matching" && <MatchingOrder at={at} />}

        {kind === "ordering" && (
          <>
            <ItemList<Seq> label="Items in order" at={[...at, "sequence"]} noun="item" min={2} max={10} make={() => ({ id: newId(), text: "" })} describe={(x) => ({ title: x.text })}>
              {(x, _i, path) => <TextInput label="Item" value={x.text} onChange={(v) => ops.set([...path, "text"], v ?? "")} />}
            </ItemList>
            <p className="text-[11.5px] text-ink-3">List them in the correct order; learners see them shuffled.</p>
          </>
        )}

        {kind === "hotspot" && <AutoAt at={[...at, "regions"]} label="Clickable areas" />}

        {kind === "numeric" && (
          <>
            <Seg label="Learners answer with" value={q.numeric?.input ?? "field"} onChange={(v) => set(["numeric", "input"], v)} options={[{ id: "field", label: "A number box" }, { id: "slider", label: "A slider" }]} />
            <div className="grid grid-cols-2 gap-2">
              <NumberInput label="Correct answer" value={q.numeric?.answer} onChange={(v) => set(["numeric", "answer"], v ?? 0)} step={q.numeric?.step ?? 1} />
              <NumberInput label="Give or take" value={q.numeric?.tolerance} onChange={(v) => set(["numeric", "tolerance"], v ?? 0)} min={0} step={q.numeric?.step ?? 1} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <NumberInput label="Lowest" value={q.numeric?.min} onChange={(v) => set(["numeric", "min"], v ?? 0)} />
              <NumberInput label="Highest" value={q.numeric?.max} onChange={(v) => set(["numeric", "max"], v ?? 100)} />
              <NumberInput label="Step" value={q.numeric?.step} onChange={(v) => v && v > 0 && set(["numeric", "step"], v)} min={0} />
            </div>
            <TextInput label="Unit" value={q.numeric?.unit} onChange={(v) => set(["numeric", "unit"], v ?? "")} placeholder="%, kg, minutes…" />
          </>
        )}

        {kind === "likert" && (
          <>
            <Seg label="Points" value={String(q.scale?.points ?? 5) as "5"} onChange={(v) => set(["scale", "points"], Number(v))} options={["3", "4", "5", "6", "7"].map((n) => ({ id: n as "5", label: n }))} />
            <div className="grid grid-cols-2 gap-2">
              <TextInput label="Lowest means" value={q.scale?.low} onChange={(v) => set(["scale", "low"], v ?? "")} />
              <TextInput label="Highest means" value={q.scale?.high} onChange={(v) => set(["scale", "high"], v ?? "")} />
            </div>
            <p className="text-[11.5px] text-ink-3">No right answer: responses are collected, never scored.</p>
          </>
        )}

        {kind === "reflection" && (
          <>
            <RichInput label="Model answer" value={q.sampleAnswer} onChange={(h) => set(["sampleAnswer"], h)} placeholder="Optional: points to consider, shown after they submit" />
            <NumberInput label="Words required" value={q.minWords ?? 0} onChange={(v) => set(["minWords"], v ?? 0)} min={0} max={500} hint="0 lets learners submit anything." />
          </>
        )}
      </Section>

      {scored && (
        <Section title="Feedback">
          <Seg
            label="Show"
            value={mode}
            onChange={(v) => set(["feedbackMode"], v)}
            options={[
              { id: "correctness", label: "Right / wrong" },
              { id: "any", label: "One message" },
              ...(kind === "single" || kind === "multiple" ? [{ id: "choice" as const, label: "Per choice" }] : []),
            ]}
          />
          {mode === "correctness" && (
            <>
              <RichInput label="When correct" value={q.feedback?.correct} onChange={(h) => set(["feedback", "correct"], h)} placeholder="That's right!" />
              <RichInput label="When incorrect" value={q.feedback?.incorrect} onChange={(h) => set(["feedback", "incorrect"], h)} placeholder="Not quite." />
            </>
          )}
          {mode === "any" && <RichInput label="Message" value={q.feedback?.any} onChange={(h) => set(["feedback", "any"], h)} hint="Shown whatever the answer." />}
          {mode === "choice" && <p className="text-[12px] text-ink-3">Each choice shows its own feedback: open a choice above to write it.</p>}
          <Switch label="Ask how sure they are" hint="Learners rate their confidence before submitting; reviews flag sure-but-wrong answers." on={!!q.confidence} onChange={(v) => set(["confidence"], v)} />
        </Section>
      )}
    </>
  );
}

const ANSWER_TITLE: Record<QuestionKind, string> = {
  single: "Choices",
  multiple: "Choices",
  "fill-in": "Answers",
  matching: "Pairs",
  ordering: "Correct order",
  hotspot: "Clickable areas",
  numeric: "Answer",
  likert: "Scale",
  reflection: "Response",
};

export function KnowledgeCheckPanel() {
  const { banks } = usePanel();
  const [retry, setRetry] = useField<boolean>("allowRetry");
  const [retries, setRetries] = useField<number | undefined>("retries");
  const [must, setMust] = useField<boolean>("requireCorrect");
  const [reveal, setReveal] = useField<"all" | "selected" | "none" | undefined>("answerReveal");
  const [bank, setBank] = useField<string | undefined>("bankId");
  return (
    <>
      {banks.length > 0 && (
        <Section>
          <Select label="Ask" value={bank} empty="The question below" options={banks.map((b) => ({ id: b.id, label: `A random question from “${b.title}”` }))} onChange={setBank} hint={bank ? "Each learner gets a different question from the bank." : undefined} />
        </Section>
      )}
      {!bank && <QuestionEditor at={[]} />}
      <Section>
        <Switch label="Must answer correctly" hint="Until they do, learners can't finish this lesson, go on to the next one or use a Continue below." on={!!must} onChange={setMust} />
        {!must && <Select
          label="Tries after the first"
          value={retry === false ? "0" : retries ? String(retries) : undefined}
          empty="No limit"
          options={[{ id: "0", label: "None" }, ...Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), label: String(i + 1) }))]}
          onChange={(v) => (setRetry(v !== "0"), setRetries(v && v !== "0" ? Number(v) : undefined))}
          hint={retry === false || retries ? "If a Continue below needs the right answer, learners can keep trying until they get it." : undefined}
        />}
        <Select
          label="After they answer, show"
          value={reveal}
          empty="The right answer, once they have it or run out of tries"
          options={[{ id: "all", label: "The right answer, straight away" }, { id: "selected", label: "Only whether they were right" }, { id: "none", label: "No answers" }]}
          onChange={setReveal}
        />
        <ColorInput label="Correct answer color" path={["content", "colors", "correct"]} placeholder="Theme color" />
        <ColorInput label="Incorrect answer color" path={["content", "colors", "incorrect"]} placeholder="Theme color" />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ survey */

type SurveyKind = "scale" | "sentiment" | "choice" | "multi" | "short" | "long";
type SQ = { id: string; kind: SurveyKind; prompt: string; required: boolean; points: number; lowLabel?: string; highLabel?: string; choices: { id: string; text: string }[]; faces?: number; labels?: string[] };
const SURVEY_KIND_LABEL: Record<SurveyKind, string> = { scale: "Scale", sentiment: "Faces", choice: "Pick one", multi: "Pick any", short: "Short answer", long: "Long answer" };
const FACE_DEFAULTS = ["Very negative", "Negative", "Neutral", "Positive", "Very positive"];

export function SurveyPanel() {
  const { block, ops } = usePanel();
  const [title, setTitle] = useField<string | undefined>("title");
  const [intro, setIntro] = useField<string | undefined>("intro");
  const [submit, setSubmit] = useField<string | undefined>("submitLabel");
  const [thanks, setThanks] = useField<string>("thanks");
  return (
    <>
      <Section>
        <TextInput label="Title" value={title} onChange={setTitle} placeholder="Optional" />
        <RichInput label="Introduction" value={intro} onChange={setIntro} placeholder="Optional: why you're asking, and that it's anonymous" />
      </Section>
      <Section title="Questions" count={(block.content as { questions: unknown[] }).questions.length}>
        <ItemList<SQ>
          label="Survey questions"
          field="questions"
          noun="question"
          min={1}
          max={30}
          make={(prev) => ({ id: newId(), kind: prev?.kind ?? "scale", prompt: "", required: false, points: 5, choices: [] })}
          describe={(x) => ({ title: plain(x.prompt), subtitle: `${SURVEY_KIND_LABEL[x.kind]}${x.required ? " · Required" : ""}` })}
        >
          {(x, i, path) => (
            <>
              <Select label="Type" value={x.kind} onChange={(k) => k && ops.set([...path, "kind"], k)} options={(Object.keys(SURVEY_KIND_LABEL) as SurveyKind[]).map((k) => ({ id: k, label: SURVEY_KIND_LABEL[k] }))} />
              <RichInput label="Question" value={x.prompt} onChange={(h) => ops.set([...path, "prompt"], h ?? "")} />
              {x.kind === "scale" && (
                <>
                  <Select label="Points" value={String(x.points) as "5"} onChange={(v) => v && ops.set([...path, "points"], Number(v))} options={["2", "3", "4", "5", "6", "7", "8", "9", "10"].map((n) => ({ id: n as "5", label: n }))} />
                  <div className="grid grid-cols-2 gap-2">
                    <TextInput label="Lowest means" value={x.lowLabel} onChange={(v) => ops.set([...path, "lowLabel"], v)} placeholder="Not at all" maxLength={60} />
                    <TextInput label="Highest means" value={x.highLabel} onChange={(v) => ops.set([...path, "highLabel"], v)} placeholder="Very" maxLength={60} />
                  </div>
                </>
              )}
              {x.kind === "sentiment" && (
                <>
                  <Seg label="Faces" value={String(x.faces ?? 5) as "5"} onChange={(v) => ops.set([...path, "faces"], v === "5" ? undefined : Number(v))} options={["2", "3", "4", "5"].map((n) => ({ id: n as "5", label: n }))} />
                  <More label="Face labels">
                    {Array.from({ length: x.faces ?? 5 }, (_, j) => (
                      <TextInput key={j} label={`Face ${j + 1}`} value={x.labels?.[j]} placeholder={FACE_DEFAULTS[[[0, 4], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4]][(x.faces ?? 5) - 2]![j]!]} maxLength={60} onChange={(v) => ops.set([...path, "labels"], Object.assign([...(x.labels ?? [])], { [j]: v ?? "" }))} />
                    ))}
                  </More>
                </>
              )}
              {(x.kind === "choice" || x.kind === "multi") && (
                <ItemList<{ id: string; text: string }> label={`Question ${i + 1} choices`} at={["questions", i, "choices"]} noun="choice" max={20} make={() => ({ id: newId(), text: "" })} describe={(c) => ({ title: c.text })}>
                  {(c, _j, cp) => <TextInput label="Choice" value={c.text} onChange={(v) => ops.set([...cp, "text"], v ?? "")} maxLength={300} />}
                </ItemList>
              )}
              <Switch label="Required" on={x.required} onChange={(v) => ops.set([...path, "required"], v)} />
            </>
          )}
        </ItemList>
      </Section>
      <Section title="After they submit">
        <TextInput label="Submit button" value={submit} onChange={setSubmit} placeholder="Submit" maxLength={40} />
        <RichInput label="Thank-you message" value={thanks} onChange={(h) => setThanks(h ?? "")} />
      </Section>
    </>
  );
}

/* ----------------------------------------------------------------- sorting */

export function SortingPanel() {
  const { block, ops } = usePanel();
  const c = block.content as { categories: { id: string; title: string }[]; items: { id: string; text: string; categoryId: string }[] };
  const [instructions, setInstructions] = useField<string | undefined>("instructions");
  const [ok, setOk] = useField<string | undefined>("feedback", "correct");
  const [no, setNo] = useField<string | undefined>("feedback", "incorrect");
  const name = (id: string) => c.categories.find((x) => x.id === id)?.title || "No category";
  return (
    <>
      <Section>
        <RichInput label="Instructions" value={instructions} onChange={setInstructions} placeholder="Sort each item into the right group." />
      </Section>
      <Section title="Categories" count={c.categories.length}>
        <ItemList<{ id: string; title: string }> label="Categories" field="categories" noun="category" min={2} max={12} make={() => ({ id: newId(), title: "" })} describe={(x) => ({ title: x.title, subtitle: `${c.items.filter((i) => i.categoryId === x.id).length} items` })}>
          {(x, _i, path) => <TextInput label="Name" value={x.title} onChange={(v) => ops.set([...path, "title"], v ?? "")} />}
        </ItemList>
      </Section>
      <Section title="Items to sort" count={c.items.length}>
        <ItemList<{ id: string; text: string; categoryId: string }>
          label="Items to sort"
          field="items"
          noun="item"
          min={2}
          max={30}
          make={(prev) => ({ id: newId(), text: "", categoryId: prev?.categoryId ?? c.categories[0]?.id ?? "" })}
          describe={(x) => ({ title: x.text, subtitle: `Belongs in: ${name(x.categoryId)}` })}
        >
          {(x, _i, path) => (
            <>
              <TextInput label="Item" value={x.text} onChange={(v) => ops.set([...path, "text"], v ?? "")} />
              {c.categories.length <= 3 ? (
                <Seg label="Belongs in" value={x.categoryId} onChange={(v) => ops.set([...path, "categoryId"], v)} options={c.categories.map((k) => ({ id: k.id, label: k.title || "Untitled" }))} />
              ) : (
                <Select label="Belongs in" value={x.categoryId} options={c.categories.map((k) => ({ id: k.id, label: k.title || "Untitled" }))} onChange={(v) => v && ops.set([...path, "categoryId"], v)} />
              )}
            </>
          )}
        </ItemList>
      </Section>
      <Section title="Feedback">
        <RichInput label="All sorted correctly" value={ok} onChange={setOk} placeholder="Nicely done!" />
        <RichInput label="Some in the wrong place" value={no} onChange={setNo} placeholder="Not quite: the highlighted items belong elsewhere." />
      </Section>
    </>
  );
}
