import goldenJson from "../../../examples/golden/the-art-of-feedback.json";
import { describe, expect, it } from "vitest";
import { Course } from "./course.ts";
import { applyText, extractText, type TextUnit } from "./translate.ts";
import { buildXliff, parseXliff, parseXml } from "./xliff.ts";

const units: TextUnit[] = [
  { id: "title", kind: "plain", text: "Safety & you <basics>" },
  { id: "lessons[l1].blocks[b1].content.body", kind: "rich", text: '<p>Wear a <strong>hard hat</strong> &amp; read the <a href="#term:g1">rules</a>.</p><ul><li>One</li><li>Two<br>lines</li></ul>' },
  { id: "labels.lessonCount", kind: "plain", text: "{n, plural, one {# lesson} other {# lessons}}" },
];
const kindOf = (id: string) => units.find((u) => u.id === id)?.kind;

describe("XLIFF 2.0", () => {
  const xml = buildXliff(units, { srcLang: "en", trgLang: "fr", original: "course-1", title: "Safety" });

  it("is well-formed XLIFF 2.0 with segments per paragraph and inline codes", () => {
    expect(xml).toContain('<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="fr">');
    expect(() => parseXml(xml)).not.toThrow();
    expect(xml).toContain('<source>Safety &amp; you &lt;basics&gt;</source>');
    // Paragraph text with paired codes; list items are their own segments; structure is ignorable.
    expect(xml).toMatch(/<segment id="s1"><source>Wear a <pc id="\d+" dataRefStart="d\d+" dataRefEnd="d\d+">hard hat<\/pc> &amp; read the <pc [^>]+>rules<\/pc>\.<\/source><\/segment>/);
    expect(xml).toMatch(/<segment id="s2"><source>One<\/source><\/segment>/);
    expect(xml).toMatch(/<segment id="s3"><source>Two<ph id="\d+" dataRef="d\d+"\/>lines<\/source><\/segment>/);
    expect(xml).toContain("<ignorable>");
    expect(xml).toContain("ICU plural syntax");
  });

  it("an untranslated file reads back as the source, exactly", () => {
    const back = parseXliff(xml, kindOf);
    expect(back).toMatchObject({ srcLang: "en", trgLang: "fr", original: "course-1" });
    expect(back.untranslated.sort()).toEqual(units.map((u) => u.id).sort());
    for (const u of units) expect(back.sources.get(u.id)).toBe(u.text);
  });

  it("translated segments come back as HTML with the codes in the translator's order", () => {
    const at = xml.indexOf('name="lessons[l1]');
    const body = xml
      .slice(at)
      .replace(/(<segment id="s1"><source>.*?<\/source>)/, (_m, s: string) => {
        const pcs = [...s.matchAll(/<pc [^>]+>/g)].map((m) => m[0]);
        return `${s}<target>Lisez les ${pcs[1]}règles</pc> &amp; portez un ${pcs[0]}casque</pc>.</target>`;
      })
      .replace(/(<segment id="s2"><source>One<\/source>)/, "$1<target>Un</target>")
      .replace(/(<segment id="s3"><source>(.*?)<\/source>)/, (_m, s: string, inner: string) => `${s}<target>${inner.replace("Two", "Deux").replace("lines", "lignes")}</target>`);
    const fr = xml.slice(0, at).replace("<source>Safety &amp; you &lt;basics&gt;</source>", "$&<target>Sécurité &amp; vous</target>") + body;
    const back = parseXliff(fr, kindOf);
    expect(back.targets.get("title")).toBe("Sécurité & vous");
    expect(back.targets.get("lessons[l1].blocks[b1].content.body")).toBe('<p>Lisez les <a href="#term:g1">règles</a> &amp; portez un <strong>casque</strong>.</p><ul><li>Un</li><li>Deux<br>lignes</li></ul>');
    expect(back.untranslated).toEqual(["labels.lessonCount"]);
  });

  it("prefills an existing translation, and refuses other formats", () => {
    const again = buildXliff(units, { srcLang: "en", trgLang: "fr", original: "c", targets: new Map([["title", "Sécurité"]]) });
    expect(parseXliff(again, kindOf).targets.get("title")).toBe("Sécurité");
    expect(() => parseXliff('<xliff version="1.2"><file/></xliff>')).toThrow(/XLIFF 2\.0/);
    expect(() => parseXliff('<!DOCTYPE x [<!ENTITY a "b">]><xliff/>')).toThrow(/Document type/);
    expect(() => parseXliff("<xliff version='2.0'><file><unit></file></xliff>")).toThrow();
  });

  it("round-trips every text in the golden course", () => {
    const golden = Course.parse(goldenJson);
    const all = extractText(golden);
    const back = parseXliff(buildXliff(all, { srcLang: "en", trgLang: "de", original: golden.id }), (id) => all.find((u) => u.id === id)?.kind);
    for (const u of all) expect(back.sources.get(u.id), u.id).toBe(u.text);
    const same = applyText(golden, back.sources);
    expect(JSON.stringify(extractText(same))).toBe(JSON.stringify(all));
  });
});

describe("XLIFF glossary module", () => {
  it("lists the unit's glossary terms before its segments, and import ignores them", () => {
    const xml = buildXliff(units, { srcLang: "en", trgLang: "fr", original: "c", glossary: (u) => (u.id === "title" ? [{ term: "Safety", translation: "Sécurité" }, { term: "Acme", translation: "Acme", note: "Don't translate" }] : []) });
    expect(xml).toContain('xmlns:gls="urn:oasis:names:tc:xliff:glossary:2.0"');
    expect(xml).toMatch(/<unit id="u1" name="title">\n {6}<gls:glossary><gls:glossEntry><gls:term source="source">Safety<\/gls:term><gls:translation>Sécurité<\/gls:translation><\/gls:glossEntry><gls:glossEntry><gls:term source="source">Acme<\/gls:term><gls:translation>Acme<\/gls:translation><gls:definition>Don&apos;t translate|Don't translate<\/gls:definition>/);
    expect(xml.match(/<gls:glossary>/g)).toHaveLength(1);
    const back = parseXliff(xml, kindOf);
    expect(back.sources.get("title")).toBe("Safety & you <basics>");
  });
});
