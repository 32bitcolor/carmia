import { describe, expect, it } from "vitest";
import { MAX_LANGUAGES, upsertEntries, glossaryFromCsv, glossaryMismatches, glossaryToCsv, normalizeEntries, parseCsv, termIn, termsIn } from "./glossary-terms";

describe("glossary CSV", () => {
  it("reads the template layout: source column, language columns, do not translate, note", () => {
    const csv = '\uFEFFen,fr,de-DE,Do not translate,Note\r\nsign in,se connecter,anmelden,,\r\n"Acme Cloud",,,yes,"Product name, ""as is"""\r\nphishing,hameçonnage,,,\r\n';
    const g = glossaryFromCsv(csv);
    expect(g.sourceLocale).toBe("en");
    expect(g.entries).toEqual([
      { term: "sign in", translations: { fr: "se connecter", "de-DE": "anmelden" } },
      { term: "Acme Cloud", translations: {}, dnt: true, note: 'Product name, "as is"' },
      { term: "phishing", translations: { fr: "hameçonnage" } },
    ]);
    // Round trip.
    expect(glossaryFromCsv(glossaryToCsv("en", g.entries)).entries).toEqual(g.entries);
  });
  it("explains bad headers", () => {
    expect(() => glossaryFromCsv("Term,fr\nx,y")).toThrow(/first column's header should be the source language/);
    expect(() => glossaryFromCsv("en,French!\nx,y")).toThrow(/Column 2 is headed "French!"/);
    expect(() => glossaryFromCsv("")).toThrow(/empty/);
  });
  it("quotes cells and neutralizes spreadsheet formulas", () => {
    expect(glossaryToCsv("en", [{ term: "=SUM(A1)", translations: { fr: "a,b" } }])).toBe("en,fr,do not translate,note\r\n\"'=SUM(A1)\",\"a,b\",,\r\n");
    expect(parseCsv('a,"b\nc"\n')).toEqual([["a", "b\nc"]]);
    // The formula guard doesn't survive a round trip into the terms.
    const risky = [{ term: "-ize", translations: { fr: "=x", de: "+1 Support" }, note: "@mention" }];
    expect(glossaryFromCsv(glossaryToCsv("en", risky)).entries).toEqual(risky);
  });
  it("merges duplicate terms and checks language tags", () => {
    expect(normalizeEntries([{ term: "Hat", translations: { fr: "chapeau" } }, { term: "hat ", translations: { de: "Hut" } }])).toEqual([{ term: "Hat", translations: { fr: "chapeau", de: "Hut" } }]);
    expect(() => normalizeEntries([{ term: "x", translations: { "not a tag!": "y" } }])).toThrow(/isn't a language tag/);
  });
});

describe("using a glossary", () => {
  const entries = normalizeEntries([
    { term: "sign in", translations: { fr: "se connecter", "pt-BR": "entrar" } },
    { term: "Acme Cloud", translations: {}, dnt: true },
    { term: "Acme", translations: { fr: "Acmé" } },
  ]);
  it("finds whole terms in rich text, longest first", () => {
    expect(termsIn("<p>Please <strong>sign in</strong> now.</p>", entries).map((e) => e.term)).toEqual(["sign in"]);
    expect(termsIn("<p>signing in</p>", entries)).toEqual([]);
    expect(termsIn("Open Acme Cloud to sign in.", entries).map((e) => e.term)).toEqual(["Acme Cloud", "sign in"]);
    expect(termsIn("Acme and Acme Cloud", entries).map((e) => e.term)).toEqual(["Acme Cloud", "Acme"]);
  });
  it("picks the translation for a language, falling back to the base language", () => {
    expect(termIn(entries[0]!, "fr-CA")).toBe("se connecter");
    expect(termIn(entries[0]!, "pt")).toBe("entrar");
    expect(termIn(entries[0]!, "de")).toBeUndefined();
    expect(termIn(entries[1]!, "ja")).toBe("Acme Cloud");
  });
  it("reports translations that don't follow it", () => {
    const units = [
      { id: "a", text: "<p>Sign in to Acme Cloud.</p>" },
      { id: "b", text: "Sign in" },
      { id: "c", text: "Nothing here" },
    ];
    const targets = new Map([
      ["a", "<p>Connectez-vous à Acme Nuage.</p>"],
      ["b", "Se connecter"],
      ["c", "Rien"],
    ]);
    expect(glossaryMismatches(units, targets, entries, "fr")).toEqual([
      { unit: "a", term: "Acme Cloud", expected: "Acme Cloud" },
      { unit: "a", term: "sign in", expected: "se connecter" },
    ]);
  });
});

describe("upsertEntries", () => {
  it("merges by term in any case, keeping the existing spelling and languages", () => {
    const base = normalizeEntries([{ term: "password", translations: { fr: "mot de passe" } }]);
    expect(upsertEntries(base, normalizeEntries([{ term: "Password", translations: { es: "contraseña" } }, { term: "vault", translations: { fr: "coffre-fort" } }]))).toEqual([
      { term: "password", translations: { fr: "mot de passe", es: "contraseña" } },
      { term: "vault", translations: { fr: "coffre-fort" } },
    ]);
  });

  it("caps the languages one term can carry", () => {
    const many = Object.fromEntries(Array.from({ length: MAX_LANGUAGES + 1 }, (_, i) => [`en-x-l${i}`, "t"]));
    expect(() => normalizeEntries([{ term: "a", translations: many }])).toThrow(/up to 200 languages/);
  });

  it("finds terms in any case, and stays fast with a full glossary over a whole course", () => {
    expect(termsIn("<p>ÄRGER und Straße</p>", [{ term: "Ärger", translations: {} }, { term: "STRASSE", translations: {} }]).map((e) => e.term)).toEqual(["Ärger"]);
    const entries = Array.from({ length: 5000 }, (_, i) => ({ term: `term number ${i}`, translations: {} }));
    const text = "<p>" + "Lorem ipsum dolor sit amet term number 42 consectetur ".repeat(4) + "</p>";
    const t = performance.now();
    for (let u = 0; u < 1000; u++) expect(termsIn(text, entries)).toHaveLength(1);
    // Was ~15 s (a regular expression per term per text).
    expect(performance.now() - t).toBeLessThan(5000);
  });
});
