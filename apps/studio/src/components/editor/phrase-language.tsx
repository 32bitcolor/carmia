"use client";

import { phraseLanguage } from "@carmia/schema";
import { Mark } from "@tiptap/react";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { findLanguages, languageName } from "@/lib/languages";
import type { Ed } from "./FormatToolbar";

/** A word or phrase in another language: <span lang="fr">. Screen readers switch voice for it (WCAG 3.1.2). */
export const PhraseLanguage = Mark.create({
  name: "phraseLanguage",
  // Typing on after it goes back to the course's language.
  inclusive: false,
  addAttributes: () => ({ lang: { default: null, parseHTML: (el: HTMLElement) => phraseLanguage(el.getAttribute("lang")) } }),
  parseHTML: () => [{ tag: "span[lang]", getAttrs: (el) => (phraseLanguage(el.getAttribute("lang")) ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});

/** Choose a language by name or code, change it, or take it off. Sits under the toolbar that opened it. */
export function LanguagePicker({ text, current, onPick, onBack, onEscape, note, className = "absolute left-0 top-full mt-1.5 [[data-up]_&]:top-auto [[data-up]_&]:bottom-full [[data-up]_&]:mt-0 [[data-up]_&]:mb-1.5" }: { text: string; current: string | null; onPick: (lang: string | null) => void; onBack: () => void; onEscape: () => void; note: string; className?: string }) {
  const [q, setQ] = useState("");
  const found = findLanguages(q);
  return (
    <div role="group" aria-label="Language of the phrase" className={`${className} z-10 w-[300px] space-y-2 rounded-xl border border-line bg-white p-3 text-[13px] shadow-[0_10px_28px_-6px_rgb(16_18_24/0.25)]`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onEscape())}>
      <button type="button" className="flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink" onClick={onBack}>
        <ArrowLeft size={12} /> Back
      </button>
      {current && (
        <p className="flex items-center justify-between gap-2 rounded-md bg-accent/10 px-2 py-1.5">
          <span>
            Marked as <strong>{languageName(current)}</strong>
          </span>
          <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => onPick(null)}>
            Remove
          </button>
        </p>
      )}
      <label className="block text-[12px] font-semibold text-ink-2">
        {current ? "Change the language" : `Language of “${text.length > 28 ? `${text.slice(0, 27)}…` : text}”`}
        <input
          autoFocus
          type="search"
          className="mt-1 w-full rounded-md border border-control bg-white px-2 py-1.5 text-[13px] font-normal outline-none focus:border-accent"
          placeholder="French, Arabic, or a code such as fr-CA"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && found[0] && q.trim() && (e.preventDefault(), onPick(found[0].code))}
        />
      </label>
      <ul className="max-h-[200px] space-y-0.5 overflow-y-auto">
        {found.map((l) => (
          <li key={l.code}>
            <button type="button" aria-pressed={l.code === current} className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left hover:bg-accent/10 focus-visible:bg-accent/10 ${l.code === current ? "font-semibold text-accent" : ""}`} onClick={() => onPick(l.code)}>
              {l.name} <span className="text-[11px] text-ink-3">{l.code}</span>
            </button>
          </li>
        ))}
        {!found.length && <li className="px-2 py-1 text-ink-3">No language called that. You can also type its code.</li>}
      </ul>
      <p className="text-[11.5px] leading-snug text-ink-3">{note}</p>
    </div>
  );
}

/** The formatting toolbar's: the language of the phrase selected in rich text. */
export function LanguagePanel({ editor, onDone }: { editor: Ed; onDone: () => void }) {
  const [{ from, to, current, text }] = useState(() => {
    const now = editor.getAttributes("phraseLanguage").lang as string | undefined;
    const { selection, doc } = editor.state;
    return { from: selection.from, to: selection.to, current: now ?? null, text: doc.textBetween(selection.from, selection.to, " ").trim() };
  });
  const range = () => editor.chain().focus().setTextSelection({ from, to });
  const pick = (lang: string | null) => {
    // Changing or removing it is about the whole marked phrase, even with part of it selected.
    if (lang) (current ? range().extendMarkRange("phraseLanguage") : range()).setMark("phraseLanguage", { lang }).run();
    else range().extendMarkRange("phraseLanguage").unsetMark("phraseLanguage").run();
    onDone();
  };
  return <LanguagePicker text={text} current={current} onPick={pick} onBack={onDone} onEscape={() => (editor.view.focus(), onDone())} note="For words that aren’t in the course’s language, so screen readers say them properly. Learners see no difference." />;
}
