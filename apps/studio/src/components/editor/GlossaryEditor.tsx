"use client";

import { Course } from "@carmia/schema";
import { BookA } from "lucide-react";
import { useMemo } from "react";
import { z } from "zod";
import { SchemaForm, type FormOps, type JsonSchema } from "./SchemaForm";

/**
 * The course glossary and footnotes. Terms are linked from rich text with the
 * "Glossary term" toolbar button (learners get a definition popover and a
 * glossary page); footnotes with the "Footnote" button (numbered per lesson).
 */
export function GlossaryEditor({ course, ops, readOnly }: { course: Course; ops: FormOps; readOnly: boolean }) {
  const schema = useMemo(() => {
    const s = z.toJSONSchema(Course, { io: "input", unrepresentable: "any" }) as JsonSchema;
    // The schema descriptions are written for AI agents (raw HTML syntax); authors get the toolbar instead.
    const list = (k: "glossary" | "footnotes" | "phrases", addLabel: string, title?: string) => ({ ...s.properties![k]!, description: undefined, addLabel, ...(title && { title }) });
    return { type: "object", properties: { glossary: list("glossary", "term"), footnotes: list("footnotes", "footnote"), phrases: list("phrases", "word or phrase", "Words in other languages") } } as JsonSchema;
  }, []);
  const used = useMemo(() => {
    const text = JSON.stringify(course.lessons);
    const count = (prefix: string, id: string) => text.split(`#${prefix}:${id}"`).length - 1 + text.split(`#${prefix}:${id}\\"`).length - 1;
    return {
      terms: course.glossary.filter((g) => count("term", g.id) === 0).length,
      notes: course.footnotes.filter((f) => count("fn", f.id) === 0).length,
    };
  }, [course]);
  return (
    <section aria-label="Glossary and footnotes" className="mx-auto max-w-[760px] space-y-5">
      <div className="rounded-xl border border-line bg-white px-5 py-4">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <BookA size={18} /> Glossary and footnotes
        </h2>
        <p className="mt-1 text-[13px] text-ink-2">
          Select a word in any text and use <strong>Glossary term</strong> or <strong>Footnote</strong> in the formatting toolbar. Learners see a definition when they tap a term, a glossary page in the course menu, and numbered notes at the end of each lesson.
        </p>
        <p className="mt-2 text-[13px] text-ink-2">
          <strong>Words in other languages</strong> are for titles, headings and labels: wherever one appears, screen readers say it properly. Add them below, or select the words in a heading. In body text, use <strong>Language</strong> in the formatting toolbar.
        </p>
        {(used.terms > 0 || used.notes > 0) && (
          <p className="mt-2 text-[12.5px] text-ink-3">
            Not linked from any text yet: {used.terms} term{used.terms === 1 ? "" : "s"}, {used.notes} footnote{used.notes === 1 ? "" : "s"}.
          </p>
        )}
      </div>
      <fieldset disabled={readOnly} className="min-w-0 rounded-xl border border-line bg-white p-5">
        <SchemaForm schema={schema} value={{ glossary: course.glossary, footnotes: course.footnotes, phrases: course.phrases }} path={[]} ops={ops} />
      </fieldset>
    </section>
  );
}
