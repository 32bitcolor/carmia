import "server-only";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { canonicalTag, glossaryLocales, normalizeEntries, termIn, termsIn, type GlossaryEntry } from "./glossary-terms";

/*
 * Translation glossaries: the organization's term lists. Everyone can read them and use them when translating;
 * editors and owners manage them. Authors pick one when they export XLIFF or an assistant translates over MCP:
 * the terms a course uses travel with the text (XLIFF Glossary module, get_translation_units), and imports are
 * checked against it.
 */

export type GlossaryRow = { id: string; name: string; sourceLocale: string; entries: GlossaryEntry[]; locales: string[]; updatedAt: Date; createdBy: string };

const row = (g: { id: string; name: string; sourceLocale: string; entries: unknown; updatedAt: Date; createdBy: { name: string } }): GlossaryRow => {
  const entries = Array.isArray(g.entries) ? (g.entries as GlossaryEntry[]) : [];
  return { id: g.id, name: g.name, sourceLocale: g.sourceLocale, entries, locales: glossaryLocales(entries), updatedAt: g.updatedAt, createdBy: g.createdBy.name };
};
const select = { id: true, name: true, sourceLocale: true, entries: true, updatedAt: true, createdBy: { select: { name: true } } } as const;

function assertEditor(user: SessionUser) {
  if (user.role === "VIEWER") throw new Error("Viewers can use glossaries but not change them.");
}

export async function listGlossaries(): Promise<GlossaryRow[]> {
  return (await prisma.translationGlossary.findMany({ orderBy: { name: "asc" }, select })).map(row);
}

export async function getGlossary(id: string): Promise<GlossaryRow> {
  const g = await prisma.translationGlossary.findUnique({ where: { id }, select });
  if (!g) throw new Error("That glossary doesn't exist. list_translation_glossaries shows them.");
  return row(g);
}

export interface GlossaryInput {
  name?: string;
  sourceLocale?: string;
  /** Replace every entry. */
  entries?: unknown;
  /** Add or change these entries (matched by term, any case), keeping the rest. */
  upsert?: unknown;
  /** Remove these terms. */
  remove?: string[];
}

export async function saveGlossary(user: SessionUser, id: string | null, input: GlossaryInput): Promise<GlossaryRow> {
  assertEditor(user);
  const prev = id ? await getGlossary(id) : null;
  const name = input.name !== undefined ? input.name.trim().slice(0, 120) : prev?.name;
  if (!name) throw new Error("Give the glossary a name.");
  const sourceLocale = input.sourceLocale !== undefined ? canonicalTag(input.sourceLocale) : (prev?.sourceLocale ?? "en");
  if (!sourceLocale) throw new Error(`"${input.sourceLocale}" isn't a language tag (en, fr, es-MX…).`);
  let entries = input.entries !== undefined ? normalizeEntries(input.entries) : (prev?.entries ?? []);
  if (input.upsert !== undefined) {
    const add = normalizeEntries(input.upsert);
    const keys = new Map(add.map((e) => [e.term.toLocaleLowerCase(), e]));
    entries = normalizeEntries([...entries.map((e) => (keys.has(e.term.toLocaleLowerCase()) ? { ...e, ...keys.get(e.term.toLocaleLowerCase()), translations: { ...e.translations, ...keys.get(e.term.toLocaleLowerCase())!.translations } } : e)), ...add.filter((a) => !entries.some((e) => e.term.toLocaleLowerCase() === a.term.toLocaleLowerCase()))]);
  }
  if (input.remove?.length) {
    const drop = new Set(input.remove.map((t) => t.trim().toLocaleLowerCase()));
    entries = entries.filter((e) => !drop.has(e.term.toLocaleLowerCase()));
  }
  const data = { name, sourceLocale, entries: entries as object[] };
  const saved = id ? await prisma.translationGlossary.update({ where: { id }, data, select }) : await prisma.translationGlossary.create({ data: { ...data, createdById: user.id }, select });
  await audit(user, "glossary.saved", { type: "glossary", id: saved.id, label: saved.name }, { terms: entries.length, created: !id });
  return row(saved);
}

export async function deleteGlossary(user: SessionUser, id: string) {
  assertEditor(user);
  const g = await getGlossary(id);
  await prisma.translationGlossary.delete({ where: { id } });
  await audit(user, "glossary.deleted", { type: "glossary", id, label: g.name }, { terms: g.entries.length });
}

/** The glossary terms a course's text uses, with what to write in `locale` (null: the glossary has no translation yet). */
export function termsForCourse(entries: GlossaryEntry[], units: { id: string; text: string }[], locale: string) {
  const used = new Map<string, GlossaryEntry>();
  for (const u of units) for (const e of termsIn(u.text, entries)) used.set(e.term.toLocaleLowerCase(), e);
  return [...used.values()].map((e) => ({ term: e.term, translation: termIn(e, locale) ?? null, do_not_translate: !!e.dnt, ...(e.note && { note: e.note }) }));
}

/** For XLIFF export: each unit's glossary terms in `locale` (approved translation, "Don't translate" notes). */
export function xliffGlossary(entries: GlossaryEntry[], locale: string) {
  return (u: { text: string }) =>
    termsIn(u.text, entries).map((e) => ({ term: e.term, ...(termIn(e, locale) && { translation: termIn(e, locale) }), ...((e.dnt || e.note) && { note: [e.dnt ? "Don't translate." : "", e.note ?? ""].filter(Boolean).join(" ") }) }));
}
