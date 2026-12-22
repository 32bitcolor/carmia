"use client";

import { BookA, Download, Plus, Trash2, Upload, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { deleteGlossaryAction, saveGlossaryAction } from "@/app/brand/glossaries/actions";
import { canonicalTag, glossaryFromCsv, glossaryLocales, glossaryToCsv, type GlossaryEntry } from "@/lib/glossary-terms";
import type { GlossaryRow } from "@/lib/translation-glossaries";

const SHOWN = 200;

function languageName(locale: string) {
  try {
    const n = new Intl.DisplayNames(["en"], { type: "language" }).of(locale);
    return n && n !== locale ? `${n} (${locale})` : locale;
  } catch {
    return locale;
  }
}

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "glossary"}.csv`;

/** Translation glossaries: a list, and an editor for the one that's open (terms × languages). */
export function GlossaryManager({ initial, canEdit }: { initial: GlossaryRow[]; canEdit: boolean }) {
  const [list, setList] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(initial[0]?.id ?? null);
  const [creating, setCreating] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const open = list.find((g) => g.id === openId) ?? null;

  const saved = (g: GlossaryRow) => {
    setList((l) => (l.some((x) => x.id === g.id) ? l.map((x) => (x.id === g.id ? g : x)) : [...l, g].sort((a, b) => a.name.localeCompare(b.name))));
    setOpenId(g.id);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
      <nav aria-label="Glossaries" className="space-y-2">
        {list.length === 0 && <p className="text-sm text-ink-3">No glossaries yet.</p>}
        <ul className="space-y-1">
          {list.map((g) => (
            <li key={g.id}>
              <button className={`flex w-full flex-col rounded-lg px-3 py-2 text-left ${g.id === openId ? "bg-accent/10 ring-1 ring-accent/30" : "hover:bg-black/[0.04]"}`} aria-current={g.id === openId ? "true" : undefined} onClick={() => (setOpenId(g.id), setCreating(false), setNote(null))}>
                <span className="text-sm font-semibold">{g.name}</span>
                <span className="text-xs text-ink-3">
                  {g.entries.length} term{g.entries.length === 1 ? "" : "s"} · {g.locales.length ? g.locales.join(", ") : "no languages yet"}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {canEdit && (
          <button className="btn-ghost h-9 w-full border border-line px-3 text-[13.5px]" onClick={() => (setCreating(true), setOpenId(null), setNote(null))}>
            <Plus size={15} aria-hidden /> New glossary
          </button>
        )}
      </nav>

      <div className="min-w-0 space-y-3">
        {/* Empty, it takes no room, so the editor lines up with the list. */}
        <p role="status" aria-live="polite" className={`min-h-5 text-sm empty:-mb-3 empty:min-h-0 ${note?.error ? "text-red-700" : "text-ink-2"}`}>
          {note?.text}
        </p>
        {creating && canEdit ? (
          <NewGlossary
            onCancel={() => setCreating(false)}
            onCreated={(g) => (saved(g), setCreating(false), setNote({ text: `Created "${g.name}". Add its terms below, or import a CSV.` }))}
            onError={(text) => setNote({ text, error: true })}
          />
        ) : open ? (
          <GlossaryEditor
            key={open.id}
            glossary={open}
            canEdit={canEdit}
            onSaved={(g) => (saved(g), setNote({ text: `Saved "${g.name}": ${g.entries.length} terms.` }))}
            onDeleted={() => {
              setList((l) => l.filter((x) => x.id !== open.id));
              setOpenId(null);
              setNote({ text: `Deleted "${open.name}".` });
            }}
            onNote={setNote}
          />
        ) : (
          <div className="card grid place-items-center gap-2 px-6 py-16 text-center">
            <BookA size={28} className="text-ink-3" aria-hidden />
            <p className="text-[15px] font-semibold">Keep your terms consistent in every language</p>
            <p className="max-w-md text-sm text-ink-2">A glossary lists your terms with their approved translations, and the product and brand names that stay as they are. {canEdit ? "Create one, or import a CSV from your translators." : "Editors and owners create them."}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function NewGlossary({ onCancel, onCreated, onError }: { onCancel: () => void; onCreated: (g: GlossaryRow) => void; onError: (text: string) => void }) {
  const [name, setName] = useState("");
  const [source, setSource] = useState("en");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card space-y-3 p-5"
      aria-labelledby="new-glossary"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await saveGlossaryAction(null, { name, sourceLocale: source, entries: [] });
        setBusy(false);
        if (r.ok && r.data) onCreated(r.data);
        else if (!r.ok) onError(r.error);
      }}
    >
      <h2 id="new-glossary" className="text-[15px] font-semibold">
        New glossary
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-ink-2">Name</span>
          <input className="field" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Product terms" autoFocus />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-ink-2">Terms are in</span>
          <input className="field" required value={source} onChange={(e) => setSource(e.target.value)} aria-describedby="new-glossary-src" />
          <span id="new-glossary-src" className="mt-1 block text-xs text-ink-3">
            The language of your original courses, as a tag: en, en-GB, fr…
          </span>
        </label>
      </div>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>
          Create glossary
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function GlossaryEditor({ glossary, canEdit, onSaved, onDeleted, onNote }: { glossary: GlossaryRow; canEdit: boolean; onSaved: (g: GlossaryRow) => void; onDeleted: () => void; onNote: (n: { text: string; error?: boolean } | null) => void }) {
  const [name, setName] = useState(glossary.name);
  const [source, setSource] = useState(glossary.sourceLocale);
  const [entries, setEntries] = useState<GlossaryEntry[]>(glossary.entries);
  const [locales, setLocales] = useState<string[]>(glossaryLocales(glossary.entries));
  const [newLang, setNewLang] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const edit = (i: number, patch: Partial<GlossaryEntry>) => (setEntries((es) => es.map((e, k) => (k === i ? { ...e, ...patch } : e))), setDirty(true));
  const shown = useMemo(() => {
    const q = filter.trim().toLocaleLowerCase();
    return entries.map((e, i) => ({ e, i })).filter(({ e }) => !q || e.term.toLocaleLowerCase().includes(q) || Object.values(e.translations).some((t) => t.toLocaleLowerCase().includes(q)));
  }, [entries, filter]);

  async function save() {
    setBusy(true);
    const r = await saveGlossaryAction(glossary.id, { name, sourceLocale: source, entries: entries.filter((e) => e.term.trim()) });
    setBusy(false);
    if (r.ok && r.data) {
      setDirty(false);
      onSaved(r.data);
    } else if (!r.ok) onNote({ text: r.error, error: true });
  }

  async function importCsv(f: File) {
    if (file.current) file.current.value = "";
    try {
      const g = glossaryFromCsv(await f.text());
      if (entries.length && !confirm(`Replace the ${entries.length} terms in "${glossary.name}" with the ${g.entries.length} in ${f.name}?`)) return;
      setEntries(g.entries);
      setLocales(glossaryLocales(g.entries));
      setSource(g.sourceLocale);
      setDirty(true);
      onNote({ text: `Read ${g.entries.length} terms from ${f.name}. Review them, then choose Save.` });
    } catch (e) {
      onNote({ text: e instanceof Error ? e.message : "That file couldn't be read.", error: true });
    }
  }

  const label = "mb-1 block text-[13px] font-semibold text-ink-2";
  const cell = "field h-8 min-w-[7.5rem] px-2 text-[13px]";
  return (
    <section className="card space-y-4 p-5" aria-labelledby="glossary-name-label">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
        <label className="block">
          <span id="glossary-name-label" className={label}>
            Name
          </span>
          <input className="field" value={name} disabled={!canEdit} maxLength={120} onChange={(e) => (setName(e.target.value), setDirty(true))} />
        </label>
        <label className="block">
          <span className={label}>Terms are in</span>
          <input className="field" value={source} disabled={!canEdit} onChange={(e) => (setSource(e.target.value), setDirty(true))} />
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-[200px] flex-1">
          <span className={label}>Find a term</span>
          <input className="field h-9" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </label>
        {canEdit && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const tag = canonicalTag(newLang);
              if (!tag) return onNote({ text: `"${newLang}" isn't a language tag (fr, de, es-MX…).`, error: true });
              if (!locales.includes(tag)) setLocales([...locales, tag].sort());
              setNewLang("");
            }}
          >
            <label className="block">
              <span className={label}>Add a language</span>
              <input className="field h-9 w-28" value={newLang} onChange={(e) => setNewLang(e.target.value)} placeholder="fr" />
            </label>
            <button className="btn-ghost h-9 border border-line px-3 text-[13px]">Add</button>
          </form>
        )}
      </div>

      {/* relative: the sr-only caption is absolutely positioned and would otherwise escape the scroller and widen the page. */}
      <div className="relative overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Terms in {glossary.name}</caption>
          <thead className="bg-canvas text-left text-[12px] text-ink-2">
            <tr>
              <th scope="col" className="px-2 py-2 font-semibold">
                Term ({source})
              </th>
              {locales.map((l) => (
                <th key={l} scope="col" className="px-2 py-2 font-semibold">
                  {languageName(l)}
                </th>
              ))}
              <th scope="col" className="px-2 py-2 font-semibold">
                Don’t translate
              </th>
              <th scope="col" className="px-2 py-2 font-semibold">
                Note
              </th>
              {canEdit && (
                <th scope="col" className="px-2 py-2">
                  <span className="sr-only">Remove</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.slice(0, SHOWN).map(({ e, i }) => (
              <tr key={i}>
                <td className="px-2 py-1.5">
                  <input className={cell} aria-label={`Term ${i + 1}`} value={e.term} disabled={!canEdit} onChange={(x) => edit(i, { term: x.target.value })} />
                </td>
                {locales.map((l) => (
                  <td key={l} className="px-2 py-1.5">
                    <input className={cell} lang={l} aria-label={`${e.term || `Term ${i + 1}`} in ${languageName(l)}`} value={e.dnt ? e.term : (e.translations[l] ?? "")} disabled={!canEdit || e.dnt} onChange={(x) => edit(i, { translations: { ...e.translations, [l]: x.target.value } })} />
                  </td>
                ))}
                <td className="px-2 py-1.5 text-center">
                  <input type="checkbox" aria-label={`Don't translate ${e.term || `term ${i + 1}`}`} checked={!!e.dnt} disabled={!canEdit} onChange={(x) => edit(i, { dnt: x.target.checked })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className={cell} aria-label={`Note for ${e.term || `term ${i + 1}`}`} value={e.note ?? ""} disabled={!canEdit} onChange={(x) => edit(i, { note: x.target.value })} />
                </td>
                {canEdit && (
                  <td className="px-2 py-1.5">
                    <button className="btn-ghost h-8 px-2 text-red-700" aria-label={`Remove ${e.term || `term ${i + 1}`}`} onClick={() => (setEntries((es) => es.filter((_, k) => k !== i)), setDirty(true))}>
                      <X size={14} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length > SHOWN && <p className="px-3 py-2 text-xs text-ink-3">Showing {SHOWN} of {shown.length} terms. Find a term to narrow the list.</p>}
        {!entries.length && <p className="px-3 py-6 text-center text-sm text-ink-3">No terms yet.</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canEdit && (
          <>
            <button className="btn-ghost h-9 border border-line px-3 text-[13px]" onClick={() => (setEntries((es) => [...es, { term: "", translations: {} }]), setDirty(true))}>
              <Plus size={14} aria-hidden /> Add term
            </button>
            <button className="btn-primary h-9" disabled={busy || !dirty} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </button>
            <input ref={file} id={`csv-${glossary.id}`} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} />
            <label htmlFor={`csv-${glossary.id}`} className="btn-ghost inline-flex h-9 cursor-pointer border border-line px-3 text-[13px]">
              <Upload size={14} aria-hidden /> Import CSV…
            </label>
          </>
        )}
        <button className="btn-ghost h-9 border border-line px-3 text-[13px]" onClick={() => download(fileName(name), glossaryToCsv(source, entries, locales))}>
          <Download size={14} aria-hidden /> Download CSV
        </button>
        <button className="btn-ghost h-9 px-3 text-[13px]" onClick={() => download("glossary-template.csv", glossaryToCsv(source, [{ term: "sign in", translations: Object.fromEntries((locales.length ? locales : ["fr", "de"]).map((l) => [l, ""])) }, { term: "Your Product Name", translations: {}, dnt: true, note: "Brand name" }], locales.length ? locales : ["fr", "de"]))}>
          CSV template
        </button>
        {canEdit && (
          <button
            className="btn-ghost ms-auto h-9 px-3 text-[13px] text-red-700"
            onClick={async () => {
              if (!confirm(`Delete "${glossary.name}" for everyone? Translations already made aren't changed.`)) return;
              const r = await deleteGlossaryAction(glossary.id);
              if (r.ok) onDeleted();
              else onNote({ text: r.error, error: true });
            }}
          >
            <Trash2 size={14} aria-hidden /> Delete glossary
          </button>
        )}
      </div>
      {dirty && canEdit && <p className="text-xs text-ink-3">Unsaved changes.</p>}
    </section>
  );
}
