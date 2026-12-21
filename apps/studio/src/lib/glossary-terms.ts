/*
 * Translation glossaries (Rise's Settings → Glossaries): an organization's approved translations of its terms,
 * per language, and terms never to translate (product names, brands). Pure helpers, shared by the server,
 * the glossary editor and the tests: CSV in and out, finding the terms a text uses, and checking a translation
 * against them.
 */

export interface GlossaryEntry {
  /** The term as written in the source language. */
  term: string;
  /** Approved translation per language tag. */
  translations: Record<string, string>;
  /** Keep the term as it is in every language (a product or brand name). */
  dnt?: boolean;
  /** Context for translators. */
  note?: string;
}

export const MAX_ENTRIES = 5000;
/** Languages one term can have translations in. */
export const MAX_LANGUAGES = 200;
const MAX_TEXT = 300;

const clean = (s: unknown, max = MAX_TEXT) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const canonicalTag = (l: string) => {
  try {
    return Intl.getCanonicalLocales(l.trim())[0] ?? "";
  } catch {
    return "";
  }
};

/** Validate and tidy entries from an editor, a CSV or an MCP call. Duplicate terms merge (later wins per language). */
export function normalizeEntries(raw: unknown): GlossaryEntry[] {
  if (!Array.isArray(raw)) throw new Error("Glossary entries are a list.");
  const byTerm = new Map<string, GlossaryEntry>();
  for (const r of raw) {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const term = clean(x.term);
    if (!term) continue;
    const translations: Record<string, string> = {};
    if (x.translations && typeof x.translations === "object")
      for (const [k, v] of Object.entries(x.translations as Record<string, unknown>)) {
        const tag = canonicalTag(k);
        const text = clean(v);
        if (!tag) throw new Error(`"${k}" isn't a language tag (try fr, de, es-MX…).`);
        if (text) translations[tag] = text;
      }
    if (Object.keys(translations).length > MAX_LANGUAGES) throw new Error(`A term can have translations in up to ${MAX_LANGUAGES} languages.`);
    const key = term.toLocaleLowerCase();
    const prev = byTerm.get(key);
    const note = clean(x.note, 500);
    byTerm.set(key, { term: prev?.term ?? term, translations: { ...prev?.translations, ...translations }, ...((x.dnt === true || prev?.dnt) && { dnt: true }), ...((note || prev?.note) && { note: note || prev!.note }) });
  }
  if (byTerm.size > MAX_ENTRIES) throw new Error(`A glossary holds up to ${MAX_ENTRIES.toLocaleString("en-US")} terms.`);
  return [...byTerm.values()];
}

/** Add or change entries (matched by term, any case; the existing spelling and other languages are kept). */
export function upsertEntries(entries: GlossaryEntry[], add: GlossaryEntry[]): GlossaryEntry[] {
  const byKey = new Map(add.map((e) => [e.term.toLocaleLowerCase(), e]));
  const merged = entries.map((e) => {
    const a = byKey.get(e.term.toLocaleLowerCase());
    return a ? { ...e, ...a, term: e.term, translations: { ...e.translations, ...a.translations } } : e;
  });
  const have = new Set(entries.map((e) => e.term.toLocaleLowerCase()));
  return normalizeEntries([...merged, ...add.filter((a) => !have.has(a.term.toLocaleLowerCase()))]);
}

/** The languages a glossary covers (its translation columns). */
export const glossaryLocales = (entries: GlossaryEntry[]) => [...new Set(entries.flatMap((e) => Object.keys(e.translations)))].sort();

/* ------------------------------------------------------------------ CSV */

/** RFC 4180 CSV (quotes, doubled quotes, commas and newlines inside quotes; a leading BOM is dropped). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}

const DNT = /^(do[ _-]?not[ _-]?translate|dnt|don't translate)$/i;
const NOTE = /^(note|notes|context|comment)$/i;
const YES = /^(y|yes|true|1|x)$/i;

/**
 * A glossary from CSV: the first column is the source term (headed by the source language tag, e.g. "en"),
 * then one column per language (headed by its tag), plus optional "do not translate" (yes/no) and "note".
 */
export function glossaryFromCsv(text: string): { sourceLocale: string; entries: GlossaryEntry[] } {
  const rows = parseCsv(text);
  if (rows.length < 1) throw new Error("The file is empty. Start from the template: a header row, then one term per row.");
  const head = rows[0]!.map((h) => h.trim());
  const sourceLocale = canonicalTag(head[0] ?? "");
  if (!sourceLocale) throw new Error(`The first column's header should be the source language (en, fr…), not "${head[0] ?? ""}".`);
  const cols = head.slice(1).map((h, i) => {
    if (DNT.test(h)) return { i: i + 1, kind: "dnt" as const };
    if (NOTE.test(h)) return { i: i + 1, kind: "note" as const };
    const tag = canonicalTag(h);
    if (!tag) throw new Error(`Column ${i + 2} is headed "${h}": use a language tag (fr, de, es-MX…), "do not translate" or "note".`);
    return { i: i + 1, kind: "lang" as const, tag };
  });
  const entries = rows.slice(1).map((r) => {
    const translations: Record<string, string> = {};
    let dnt = false;
    let note = "";
    for (const c of cols) {
      const v = unguard((r[c.i] ?? "").trim());
      if (c.kind === "dnt") dnt = YES.test(v);
      else if (c.kind === "note") note = v;
      else if (v) translations[c.tag] = v;
    }
    return { term: unguard(r[0] ?? ""), translations, dnt, note };
  });
  return { sourceLocale, entries: normalizeEntries(entries) };
}

/** Undo the export's spreadsheet-formula guard (a ' before =, +, -, @ or a tab), so a download imports back unchanged. */
const unguard = (v: string) => (/^'[=+\-@\t]/.test(v) ? v.slice(1) : v);
const csvCell = (v: string) => (/[",\r\n]/.test(v) || /^[=+\-@\t]/.test(v) ? `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"` : v);

/** The glossary as CSV (the same layout it's imported from). */
export function glossaryToCsv(sourceLocale: string, entries: GlossaryEntry[], extraLocales: string[] = []): string {
  const locales = [...new Set([...glossaryLocales(entries), ...extraLocales])].sort();
  const lines = [[sourceLocale, ...locales, "do not translate", "note"].map(csvCell).join(",")];
  for (const e of entries) lines.push([e.term, ...locales.map((l) => e.translations[l] ?? ""), e.dnt ? "yes" : "", e.note ?? ""].map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------ use */

/** The translation to use for `entry` in `locale` (exact tag, else the base language), or undefined. */
export function termIn(entry: GlossaryEntry, locale: string): string | undefined {
  if (entry.dnt) return entry.term;
  const t = entry.translations;
  if (t[locale]) return t[locale];
  const base = locale.split("-")[0]!.toLowerCase();
  const key = Object.keys(t).find((k) => k.toLowerCase() === base) ?? Object.keys(t).find((k) => k.split("-")[0]!.toLowerCase() === base);
  return key ? t[key] : undefined;
}

const plainOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const termRe = (term: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, "giu");

/** Whether `text` uses `term` as a whole word (any case; Unicode letters count as word characters). */
export function usesTerm(text: string, term: string): boolean {
  return termRe(term).test(plainOf(text));
}

/** Entries longest term first, with their cased forms: worked out once per glossary, not once per text. */
const PREPARED = new WeakMap<readonly GlossaryEntry[], { e: GlossaryEntry; tl: string; tu: string }[]>();
function prepared(entries: readonly GlossaryEntry[]) {
  let p = PREPARED.get(entries);
  if (!p) PREPARED.set(entries, (p = [...entries].sort((a, b) => b.term.length - a.term.length).map((e) => ({ e, tl: e.term.toLowerCase(), tu: e.term.toUpperCase() }))));
  return p;
}

/** The glossary entries a text uses, longest terms first. A term inside a longer one ("Acme" in "Acme Cloud") doesn't count there. */
export function termsIn(text: string, entries: GlossaryEntry[]): GlossaryEntry[] {
  let rest = plainOf(text);
  // A cheap substring check first: building a regular expression per term per text took ~15 ms a text with a
  // full glossary (seconds for a course, blocking the server). Lower and upper case both, so case folding the
  // two disagree on (rare letters) still reaches the real test.
  const lower = rest.toLowerCase();
  const upper = rest.toUpperCase();
  const out: GlossaryEntry[] = [];
  for (const { e, tl, tu } of prepared(entries)) {
    if (!lower.includes(tl) && !upper.includes(tu)) continue;
    const re = termRe(e.term);
    if (!re.test(rest)) continue;
    out.push(e);
    rest = rest.replace(re, (m) => " ".repeat(m.length));
  }
  return out;
}

export interface GlossaryMismatch {
  unit: string;
  term: string;
  /** What the glossary asks for in the target language. */
  expected: string;
}

/**
 * Translated text that doesn't follow the glossary: the source uses a term, and the translation lacks the
 * approved translation (or, for a "don't translate" term, the term itself).
 */
export function glossaryMismatches(units: { id: string; text: string }[], targets: Map<string, string>, entries: GlossaryEntry[], locale: string): GlossaryMismatch[] {
  const out: GlossaryMismatch[] = [];
  for (const u of units) {
    const t = targets.get(u.id);
    if (t === undefined) continue;
    for (const e of termsIn(u.text, entries)) {
      const want = termIn(e, locale);
      if (want && !plainOf(t).toLocaleLowerCase().includes(want.toLocaleLowerCase())) out.push({ unit: u.id, term: e.term, expected: want });
    }
  }
  return out;
}
