"use client";

import { Question, QuizSettings, starterQuestion, withKind, type Lesson, type QuestionBank, type QuestionKind } from "@carmia/schema";
import { ArrowDown, ArrowUp, CheckSquare, ChevronRight, CircleDot, Copy, Eye, Gauge, Library, ListOrdered, MousePointerClick, NotebookPen, Plus, Shuffle, SlidersHorizontal, TextCursorInput, Trash2, Waypoints } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { SchemaForm, type FormOps, type JsonSchema } from "./SchemaForm";

const KINDS: { id: QuestionKind; label: string; icon: typeof CircleDot }[] = [
  { id: "single", label: "Single choice", icon: CircleDot },
  { id: "multiple", label: "Multiple choice", icon: CheckSquare },
  { id: "fill-in", label: "Fill in", icon: TextCursorInput },
  { id: "matching", label: "Matching", icon: Waypoints },
  { id: "ordering", label: "Ordering", icon: ListOrdered },
  { id: "hotspot", label: "Hotspot", icon: MousePointerClick },
  { id: "numeric", label: "Numeric", icon: SlidersHorizontal },
  { id: "likert", label: "Rating", icon: Gauge },
  { id: "reflection", label: "Reflection", icon: NotebookPen },
];
const kindOf = (k: QuestionKind) => KINDS.find((x) => x.id === k)!;
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const uid = () => Math.random().toString(36).slice(2, 10);

/** JSON Schema of one question, without `kind` (picked with the segmented control instead). */
function useQuestionSchema(): JsonSchema {
  return useMemo(() => {
    const s = z.toJSONSchema(Question, { io: "input", unrepresentable: "any" }) as JsonSchema;
    const { kind: _kind, ...rest } = s.properties ?? {};
    void _kind;
    return { ...s, properties: rest };
  }, []);
}

/** A list of questions (a quiz's or a bank's). `ops` paths are relative to the owner (lesson or bank). */
export function QuestionList({ questions, basePath, ops, readOnly, banks, emptyHint }: { questions: Question[]; basePath: (string | number)[]; ops: FormOps; readOnly: boolean; banks: { id: string; title: string }[]; emptyHint: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const schema = useQuestionSchema();
  const add = (kind: QuestionKind) => {
    const id = uid();
    ops.array(basePath, { insert: { id, ...starterQuestion(kind) } });
    setOpen(id);
  };
  return (
    <div className="space-y-2">
      {questions.length === 0 && <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-ink-3">{emptyHint}</p>}
      {questions.map((q, i) => {
        const K = kindOf(q.kind);
        const expanded = open === q.id;
        return (
          <div key={q.id} className="rounded-xl border border-line bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
            <div className="flex items-center gap-2 px-3 py-2.5">
              <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => setOpen(expanded ? null : q.id)} aria-expanded={expanded}>
                <ChevronRight size={15} className={`shrink-0 text-ink-3 transition ${expanded ? "rotate-90" : ""}`} />
                <span className="w-5 shrink-0 text-right text-xs font-semibold tabular-nums text-ink-3">{i + 1}</span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-canvas px-1.5 py-0.5 text-[11.5px] font-semibold text-ink-2">
                  <K.icon size={12} /> {K.label}
                </span>
                <span className="min-w-0 truncate text-[13.5px] text-ink">{plain(q.question) || <em className="text-ink-3">Untitled question</em>}</span>
              </button>
              {!readOnly && (
                <span className="flex shrink-0 items-center">
                  <IconBtn label="Move up" disabled={i === 0} onClick={() => ops.array(basePath, { move: i, to: i - 1 })} icon={ArrowUp} />
                  <IconBtn label="Move down" disabled={i === questions.length - 1} onClick={() => ops.array(basePath, { move: i, to: i + 1 })} icon={ArrowDown} />
                  <IconBtn label="Duplicate question" onClick={() => ops.array(basePath, { insert: { ...structuredClone(q), id: uid() }, at: i + 1 })} icon={Copy} />
                  <IconBtn label="Delete question" onClick={() => ops.array(basePath, { remove: i })} icon={Trash2} />
                </span>
              )}
            </div>
            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="space-y-4 border-t border-line px-4 py-4">
                    <div role="radiogroup" aria-label="Question type" className="flex flex-wrap gap-1 rounded-lg bg-canvas p-1">
                      {KINDS.map((k) => (
                        <button
                          key={k.id}
                          role="radio"
                          aria-checked={q.kind === k.id}
                          disabled={readOnly}
                          onClick={() => q.kind !== k.id && ops.set([...basePath, i], withKind(q, k.id))}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold transition ${q.kind === k.id ? "bg-white text-ink shadow-sm" : "text-ink-3 hover:text-ink-2"}`}
                        >
                          <k.icon size={13} /> {k.label}
                        </button>
                      ))}
                    </div>
                    <fieldset disabled={readOnly} className="min-w-0">
                      <SchemaForm schema={schema} value={q} path={[...basePath, i]} ops={ops} banks={banks} />
                    </fieldset>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="mr-1 text-[12.5px] font-semibold text-ink-3">Add</span>
          {KINDS.map((k) => (
            <button key={k.id} className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={() => add(k.id)}>
              <k.icon size={13} /> {k.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function IconBtn({ label, icon: Icon, onClick, disabled }: { label: string; icon: typeof Plus; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid size-7 place-items-center rounded-md text-ink-3 transition hover:bg-black/5 hover:text-ink disabled:opacity-30">
      <Icon size={14} />
    </button>
  );
}

/** Quiz lesson editor: settings, questions, and random draws from banks. Edits go to the live document. */
export function QuizEditor({ lesson, lessons, banks, ops, readOnly, onPreview, onOpenBanks }: { lesson: Lesson; lessons: { id: string; title: string }[]; banks: QuestionBank[]; ops: FormOps; readOnly: boolean; onPreview: () => void; onOpenBanks: () => void }) {
  const quiz = lesson.quiz ?? QuizSettings.parse({});
  const settingsSchema = useMemo(() => {
    const s = z.toJSONSchema(QuizSettings, { io: "input", unrepresentable: "any" }) as JsonSchema;
    const { questions: _q, draws: _d, ...rest } = s.properties ?? {};
    void _q, void _d;
    return { ...s, properties: rest };
  }, []);
  const bankList = banks.map((b) => ({ id: b.id, title: b.title }));
  const drawn = quiz.draws.reduce((n, d) => n + Math.min(d.count, banks.find((b) => b.id === d.bankId)?.questions.length ?? 0), 0);

  return (
    <section aria-label="Quiz" className="mx-auto mt-6 max-w-[1180px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-5 py-4">
        <div>
          <h2 className="text-[15px] font-bold">Quiz</h2>
          <p className="text-[13px] text-ink-3">
            {quiz.questions.length + drawn} question{quiz.questions.length + drawn === 1 ? "" : "s"} per attempt · {quiz.passingScore}% to pass · {quiz.attempts === 0 ? "unlimited attempts" : `${quiz.attempts} attempt${quiz.attempts === 1 ? "" : "s"}`}
            {quiz.timeLimit ? ` · ${quiz.timeLimit} min` : ""}
          </p>
        </div>
        <button className="btn-ghost h-8 border border-line text-[13px]" onClick={onPreview}>
          <Eye size={14} /> Try the quiz
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <div>
            <h3 className="mb-2 text-[13px] font-bold">Questions</h3>
            <QuestionList questions={quiz.questions} basePath={["quiz", "questions"]} ops={ops} readOnly={readOnly} banks={bankList} emptyHint="No questions yet. Add one below, or draw random questions from a question bank." />
          </div>
          <div>
            <h3 className="mb-1 flex items-center gap-1.5 text-[13px] font-bold">
              <Shuffle size={14} /> Random questions from banks
            </h3>
            <p className="mb-2 text-[12.5px] text-ink-3">Each attempt draws different questions, so retakes aren’t a memory test.</p>
            {banks.length === 0 ? (
              <button className="btn-ghost h-8 border border-dashed border-line text-[13px]" onClick={onOpenBanks}>
                <Library size={14} /> Create a question bank
              </button>
            ) : (
              <div className="space-y-2">
                {quiz.draws.map((d, i) => (
                  <div key={d.id} className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2">
                    <span className="text-[13px] text-ink-2">Draw</span>
                    <input
                      type="number"
                      aria-label="Number of questions"
                      min={1}
                      max={50}
                      className="field h-8 w-16 px-2"
                      value={d.count}
                      disabled={readOnly}
                      onChange={(e) => e.target.value && ops.set(["quiz", "draws", i, "count"], Math.max(1, Math.min(50, Number(e.target.value))))}
                    />
                    <span className="text-[13px] text-ink-2">from</span>
                    <select aria-label="Question bank" className="field h-8 flex-1" value={d.bankId} disabled={readOnly} onChange={(e) => ops.set(["quiz", "draws", i, "bankId"], e.target.value)}>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} ({b.questions.length})
                        </option>
                      ))}
                    </select>
                    {!readOnly && <IconBtn label="Remove draw" icon={Trash2} onClick={() => ops.array(["quiz", "draws"], { remove: i })} />}
                  </div>
                ))}
                {!readOnly && (
                  <button className="btn-ghost h-8 border border-line text-[13px]" onClick={() => ops.array(["quiz", "draws"], { insert: { id: uid(), bankId: banks[0]!.id, count: Math.min(5, banks[0]!.questions.length || 5) } })}>
                    <Plus size={14} /> Add a random draw
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <aside className="h-fit rounded-xl border border-line bg-white p-4">
          <h3 className="mb-3 text-[13px] font-bold">Settings</h3>
          <fieldset disabled={readOnly} className="min-w-0">
            <SchemaForm schema={settingsSchema} value={quiz} path={["quiz"]} ops={ops} lessons={lessons} />
          </fieldset>
        </aside>
      </div>
    </section>
  );
}

/** What the course's banks page can do with the organization's question library. */
export interface BankLibrary {
  /** null until loaded. */
  banks: { id: string; title: string; description: string; version: number; questions: number }[] | null;
  add: (libraryId: string) => Promise<void>;
  save: (bankId: string) => Promise<void>;
  update: (bankId: string, libraryId: string) => Promise<void>;
  unlink: (bankId: string) => void;
}

/** Course-level question banks. */
export function BanksEditor({ banks, readOnly, onAdd, onDelete, bankOps, library }: { banks: QuestionBank[]; readOnly: boolean; onAdd: () => void; onDelete: (id: string) => void; bankOps: (bankId: string) => FormOps; library: BankLibrary }) {
  const list = banks.map((b) => ({ id: b.id, title: b.title }));
  const [picker, setPicker] = useState(false);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const linked = new Set(banks.map((b) => b.libraryId).filter(Boolean));
  const shown = (library.banks ?? []).filter((l) => `${l.title} ${l.description}`.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <section aria-label="Question banks" className="mx-auto max-w-[920px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Question banks</h1>
          <p className="mt-0.5 max-w-xl text-[13px] text-ink-3">Pools of questions. Quizzes draw a random set from them on each attempt, and a knowledge check can show one at random.</p>
        </div>
        {!readOnly && (
          <div className="flex items-center gap-2">
            <button className="btn-ghost h-9 border border-line" aria-expanded={picker} onClick={() => setPicker((o) => !o)}>
              <Library size={15} /> Add from library
            </button>
            <button className="btn-primary h-9" onClick={onAdd}>
              <Plus size={15} /> New bank
            </button>
          </div>
        )}
      </div>

      {picker && !readOnly && (
        <div role="region" aria-label="Question library" className="space-y-3 rounded-xl border border-line bg-canvas p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-ink-2">
              Shared with your whole team. You get a copy that stays in step with the library: <strong className="font-semibold">you choose when to update it</strong>.
            </p>
            <a href="/banks" target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-brand-ink underline-offset-2 hover:underline">
              Manage the library
            </a>
          </div>
          {library.banks === null ? (
            <p className="text-sm text-ink-3">Loading the library…</p>
          ) : library.banks.length === 0 ? (
            <p className="text-sm text-ink-3">The library is empty. Use “Save to library” on one of this course’s banks to start it.</p>
          ) : (
            <>
              {library.banks.length > 6 && <input aria-label="Search the library" className="field h-9 w-full" placeholder="Search the library" value={filter} onChange={(e) => setFilter(e.target.value)} />}
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {shown.map((l) => (
                  <li key={l.id} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-white p-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold">{l.title}</p>
                      <p className="text-[12.5px] text-ink-3">
                        {l.questions} question{l.questions === 1 ? "" : "s"} · version {l.version}
                      </p>
                      {l.description && <p className="mt-1 line-clamp-2 text-[12.5px] text-ink-2">{l.description}</p>}
                    </div>
                    <button className="btn-ghost h-8 shrink-0 border border-line px-2.5 text-[12.5px]" disabled={linked.has(l.id) || busy === `add:${l.id}`} onClick={() => run(`add:${l.id}`, () => library.add(l.id))}>
                      {linked.has(l.id) ? "Added" : "Add"}
                    </button>
                  </li>
                ))}
                {shown.length === 0 && <li className="text-sm text-ink-3">Nothing matches.</li>}
              </ul>
            </>
          )}
        </div>
      )}

      {banks.length === 0 && <p className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-sm text-ink-3">No question banks yet.</p>}
      {banks.map((b) => {
        const ops = bankOps(b.id);
        const lib = b.libraryId ? library.banks?.find((l) => l.id === b.libraryId) : undefined;
        const behind = lib && b.libraryVersion !== undefined && lib.version > b.libraryVersion;
        const gone = !!b.libraryId && library.banks !== null && !lib;
        const locked = readOnly || !!b.libraryId;
        return (
          <div key={b.id} className="space-y-3 rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Library size={16} className="text-ink-3" />
              <input aria-label="Bank title" className="h-9 min-w-0 flex-1 rounded-md px-2 text-[15px] font-semibold outline-none hover:bg-black/[0.03] focus:bg-black/[0.03]" value={b.title} readOnly={locked} onChange={(e) => ops.set(["title"], e.target.value)} />
              <span className="text-[12.5px] text-ink-3">{b.questions.length} question{b.questions.length === 1 ? "" : "s"}</span>
              {!readOnly && <IconBtn label={`Delete ${b.title}`} icon={Trash2} onClick={() => confirm(`Delete the bank "${b.title}" and its questions from this course?`) && onDelete(b.id)} />}
            </div>
            {b.libraryId ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-[13px]">
                <span className="font-semibold text-ink-2">From the library</span>
                <span className="text-ink-3">version {b.libraryVersion ?? "?"}</span>
                {behind && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11.5px] font-semibold text-amber-900">
                    Update available: version {lib!.version}
                  </span>
                )}
                {gone && <span className="rounded-full bg-black/10 px-2 py-0.5 text-[11.5px] font-semibold text-ink-2">No longer in the library</span>}
                <span className="ml-auto flex flex-wrap items-center gap-1.5">
                  {behind && !readOnly && (
                    <button className="btn-primary h-8 px-3 text-[12.5px]" disabled={busy === `up:${b.id}`} onClick={() => run(`up:${b.id}`, () => library.update(b.id, b.libraryId!))}>
                      Update this course’s copy
                    </button>
                  )}
                  {!gone && (
                    <a href={`/banks/${b.libraryId}`} target="_blank" rel="noreferrer" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]">
                      {readOnly ? "View" : "Edit"} in library
                    </a>
                  )}
                  {!readOnly && (
                    <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" title="Keep these questions in this course only, and edit them here" onClick={() => confirm(`Unlink "${b.title}" from the library? You can then edit its questions here, but it won't get library updates.`) && library.unlink(b.id)}>
                      Unlink
                    </button>
                  )}
                </span>
              </div>
            ) : (
              !readOnly && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-[13px]">
                  <span className="text-ink-3">Only in this course.</span>
                  <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" disabled={b.questions.length === 0 || busy === `save:${b.id}`} title={b.questions.length === 0 ? "Add a question first" : "Share this bank with your team"} onClick={() => run(`save:${b.id}`, () => library.save(b.id))}>
                    Save to library
                  </button>
                </div>
              )
            )}
            <QuestionList questions={b.questions} basePath={["questions"]} ops={ops} readOnly={locked} banks={list} emptyHint="This bank is empty. Add questions below." />
          </div>
        );
      })}
    </section>
  );
}
