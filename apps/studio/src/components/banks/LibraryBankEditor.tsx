"use client";

import { Question } from "@courseforge/schema";
import { Check, Library, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteLibraryBankAction, saveLibraryBankAction } from "@/app/banks/actions";
import { QuestionList } from "@/components/editor/QuizEditor";
import type { FormOps, Path } from "@/components/editor/SchemaForm";

type Draft = { title: string; description: string; questions: Record<string, unknown>[] };

/** Apply a form edit to a plain JSON draft (the library edits one bank, with no collaborative document). */
function setAt(root: Record<string, unknown>, path: Path, value: unknown) {
  let node: any = root; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const seg of path.slice(0, -1)) node = node[seg] ??= {};
  const last = path[path.length - 1]!;
  if (value === undefined) {
    if (Array.isArray(node)) node.splice(Number(last), 1);
    else delete node[last];
  } else node[last] = value;
}
function arrayAt(root: Record<string, unknown>, path: Path, op: Parameters<FormOps["array"]>[1]) {
  let node: any = root; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const seg of path) node = node[seg] ??= [];
  if (!Array.isArray(node)) throw new Error(`${path.join(".")} is not a list`);
  if ("insert" in op) node.splice(Math.min(op.at ?? node.length, node.length), 0, op.insert);
  else if ("remove" in op) node.splice(op.remove, 1);
  else {
    const [item] = node.splice(op.move, 1);
    node.splice(Math.max(0, Math.min(op.to, node.length)), 0, item);
  }
}

export function LibraryBankEditor({ id, initial, version: v0, canEdit, canDelete, createdBy }: { id: string; initial: Draft; version: number; canEdit: boolean; canDelete: boolean; createdBy: string }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [version, setVersion] = useState(v0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edit = useCallback((fn: (d: Draft) => void) => {
    setDraft((d) => {
      const next = structuredClone(d);
      try {
        fn(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't make that change.");
        return d;
      }
      return next;
    });
    setDirty(true);
    setSaved(false);
  }, []);
  const ops: FormOps = useMemo(
    () => ({
      set: (path, value) => edit((d) => setAt(d as unknown as Record<string, unknown>, path, value)),
      array: (path, op) => edit((d) => arrayAt(d as unknown as Record<string, unknown>, path, op)),
    }),
    [edit],
  );

  // What's wrong with the draft, if anything (saving is blocked until it's fixed).
  const problem = useMemo(() => {
    if (!draft.title.trim()) return "Give the bank a title.";
    for (const [i, q] of draft.questions.entries()) {
      const r = Question.safeParse(q);
      if (!r.success) {
        const issue = r.error.issues[0]!;
        return `Question ${i + 1}: ${issue.path.length ? `${issue.path.join(" › ")}: ` : ""}${issue.message}`;
      }
    }
    return null;
  }, [draft]);

  const latest = useRef({ draft, version, dirty, problem, saving });
  latest.current = { draft, version, dirty, problem, saving };
  const save = useCallback(async () => {
    const s = latest.current;
    if (!s.dirty || s.problem || s.saving) return;
    setSaving(true);
    setError(null);
    const r = await saveLibraryBankAction(id, { title: s.draft.title, description: s.draft.description, questions: s.draft.questions }, s.version);
    setSaving(false);
    if (!r.ok) return setError(r.error);
    setVersion(r.version);
    setDirty(false);
    setSaved(true);
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") (e.preventDefault(), void save());
    };
    const warn = (e: BeforeUnloadEvent) => latest.current.dirty && e.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", warn);
    return () => (window.removeEventListener("keydown", onKey), window.removeEventListener("beforeunload", warn));
  }, [save]);

  return (
    <main className="mx-auto max-w-[920px] space-y-5 px-6 py-8">
      <Link href="/banks" className="text-[13px] text-ink-3 hover:text-ink hover:underline">
        ← Question banks
      </Link>
      <div className="space-y-3 rounded-xl border border-line bg-white p-4">
        <div className="flex items-center gap-2">
          <Library size={18} className="text-ink-3" aria-hidden />
          <input aria-label="Bank title" className="h-10 min-w-0 flex-1 rounded-md px-2 text-[20px] font-bold tracking-tight outline-none hover:bg-black/[0.03] focus:bg-black/[0.03]" value={draft.title} readOnly={!canEdit} onChange={(e) => ops.set(["title"], e.target.value)} />
          <span className="whitespace-nowrap text-[12.5px] text-ink-3">
            Version {version} · {draft.questions.length} question{draft.questions.length === 1 ? "" : "s"}
          </span>
          {canEdit && (
            <button className="btn-primary h-9" disabled={!dirty || saving || !!problem} onClick={save} title="Save (Ctrl+S)">
              {saving ? <Loader2 size={15} className="animate-spin" /> : saved && !dirty ? <Check size={15} /> : null}
              {saved && !dirty ? "Saved" : "Save"}
            </button>
          )}
        </div>
        <textarea
          aria-label="Description"
          className="field min-h-[3.25rem] w-full resize-y text-[13.5px]"
          placeholder="What this bank covers, who it's for, anything a course author should know before using it."
          value={draft.description}
          readOnly={!canEdit}
          maxLength={400}
          onChange={(e) => ops.set(["description"], e.target.value)}
        />
        <p className="text-[12.5px] text-ink-3">
          Added by {createdBy}. Courses that use this bank hold a copy and see <strong className="font-semibold text-ink-2">Update available</strong> when you save a new version; nothing changes under a live course until its author updates it.
        </p>
        {!canEdit && <p className="text-[13px] text-ink-2">You can look at this bank but not change it.</p>}
        {(error || (dirty && problem)) && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-800">
            {error ?? `${problem} Fix this to save.`}
          </p>
        )}
      </div>

      <QuestionList questions={draft.questions as never} basePath={["questions"]} ops={ops} readOnly={!canEdit} banks={[]} emptyHint="This bank is empty. Add questions below." />

      {canDelete && (
        <form
          action={async () => {
            if (confirm(`Delete "${draft.title}" from the library? Courses that already use it keep their copies.`)) {
              const r = await deleteLibraryBankAction(id);
              if (r && !r.ok) setError(r.error);
            }
          }}
          className="border-t border-line pt-5"
        >
          <button className="btn-ghost h-9 border border-line text-[13px] text-red-700">
            <Trash2 size={14} /> Delete from library
          </button>
        </form>
      )}
    </main>
  );
}
