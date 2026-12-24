import goldenJson from "../../../examples/golden/the-art-of-feedback.json";
import { describe, expect, it } from "vitest";
import { Course } from "./course.ts";
import { formatMessage, makeT, phraseLanguage, splitPhrases, textDirection } from "./labels.ts";
import { LABEL_KEYS } from "./labels-all.ts";
import { applyText, extractText } from "./translate.ts";
import { buildXliff, parseXliff } from "./xliff.ts";

const golden = Course.parse(goldenJson);

describe("translation units", () => {
  const c = Course.parse({
    id: "c", title: "Safety", description: "<p>Stay <strong>safe</strong>.</p>",
    lessons: [
      { id: "l1", title: "Intro", blocks: [
        { id: "b1", type: "text", variant: "heading-paragraph", content: { heading: "Hello", body: "<p>Body</p>" }, style: { surface: "raised" } },
        { id: "b2", type: "image", variant: "full", content: { image: { src: "/assets/x.jpg", alt: "A hard hat" } } },
        { id: "b3", type: "code-snippet", content: { code: "print('hi')", language: "python", caption: "Say hi" } },
      ] },
      { id: "q", type: "quiz", title: "Check", quiz: { questions: [{ id: "qa", kind: "fill-in", question: "<p>Color?</p>", answers: ["red", "Red"] }] } },
    ],
  });
  const units = extractText(c, { labels: false });
  const byId = Object.fromEntries(units.map((u) => [u.id, u]));

  it("finds text by schema, with id-based paths, and nothing else", () => {
    expect(byId["title"]).toMatchObject({ kind: "plain", text: "Safety" });
    expect(byId["description"]!.kind).toBe("rich");
    expect(byId["lessons[l1].blocks[b1].content.heading"]!.text).toBe("Hello");
    expect(byId["lessons[l1].blocks[b2].content.image.alt"]!.text).toBe("A hard hat");
    expect(byId["lessons[l1].blocks[b3].content.caption"]!.text).toBe("Say hi");
    expect(byId["lessons[q].quiz.questions[qa].answers[1]"]!.text).toBe("Red");
    const all = units.map((u) => u.text);
    for (const never of ["/assets/x.jpg", "raised", "print('hi')", "python", "heading-paragraph", "l1", "en", "meridian"]) expect(all).not.toContain(never);
  });

  it("applies translations back, leaving everything else alone", () => {
    const fr = applyText(c, { title: "Sécurité", "lessons[l1].blocks[b1].content.heading": "Bonjour", "lessons[q].quiz.questions[qa].answers[0]": "rouge", "labels.startCourse": "Commencer" });
    expect(fr.title).toBe("Sécurité");
    expect((fr.lessons[0]!.blocks[0]!.content as { heading: string }).heading).toBe("Bonjour");
    expect((fr.lessons[0]!.blocks[0]!.content as { body: string }).body).toBe("<p>Body</p>");
    expect(fr.lessons[1]!.quiz!.questions[0]).toMatchObject({ answers: ["rouge", "Red"] });
    expect(fr.labels.startCourse).toBe("Commencer");
    expect(Course.safeParse(fr).success).toBe(true);
    // The original is untouched.
    expect(c.title).toBe("Safety");
  });

  it("round-trips the golden course and every player label", () => {
    const all = extractText(golden);
    expect(all.filter((u) => u.id.startsWith("labels.")).length).toBe(LABEL_KEYS.length);
    expect(new Set(all.map((u) => u.id)).size).toBe(all.length);
    const upper = applyText(golden, Object.fromEntries(all.map((u) => [u.id, `«${u.text}»`])));
    expect(extractText(upper).every((u) => u.text.startsWith("«"))).toBe(true);
    expect(Course.safeParse(upper).success).toBe(true);
  });
});

describe("labels", () => {
  it("formats values and plurals in the course's language", () => {
    expect(formatMessage("{n, plural, one {# lesson} other {# lessons}}", { n: 1 })).toBe("1 lesson");
    expect(formatMessage("{n, plural, one {# lesson} other {# lessons}}", { n: 3 })).toBe("3 lessons");
    expect(formatMessage("{n, plural, =0 {None left} one {# left} other {# left}}", { n: 0 })).toBe("None left");
    // Arabic has a "two" form.
    expect(formatMessage("{n, plural, one {درس} two {درسان} other {# دروس}}", { n: 2 }, "ar")).toBe("درسان");
    expect(formatMessage("Hello {name}, {missing}", { name: "Ada" })).toBe("Hello Ada, {missing}");
    expect(makeT({ startCourse: "Commencer" }, "fr")("startCourse")).toBe("Commencer");
    expect(makeT(undefined)("questionOf", { n: 2, total: 5 })).toBe("Question 2 of 5");
  });
  it("knows which languages are written right to left", () => {
    expect(["ar", "he", "fa-IR", "ur", "ku-Arab"].map(textDirection)).toEqual(["rtl", "rtl", "rtl", "rtl", "rtl"]);
    expect(["en", "fr-CA", "zh-Hans", undefined].map(textDirection)).toEqual(["ltr", "ltr", "ltr", "ltr"]);
  });
});

describe("the language picker's labels", () => {
  const KEYS = ["language", "chooseLanguage", "languageProgressDiffers"] as const;
  const units = extractText(golden);

  it("are translation units (get_translation_units, XLIFF, apply_translation)", () => {
    for (const k of KEYS) expect(units.find((u) => u.id === `labels.${k}`)).toMatchObject({ kind: "plain" });
  });

  it("a translation made before they existed reports them as untranslated, and an XLIFF round trip fills them in", () => {
    const old = applyText(golden, { "labels.startCourse": "Commencer" });
    const ids = new Set(units.map((u) => u.id));
    // What a translation already has: only text that differs from the source.
    const have = new Map(extractText(old).filter((u) => ids.has(u.id) && units.find((x) => x.id === u.id)!.text !== u.text).map((u) => [u.id, u.text]));
    for (const k of KEYS) expect(have.has(`labels.${k}`)).toBe(false);
    const xml = buildXliff(units, { srcLang: "en", trgLang: "fr", original: golden.id, title: golden.title, targets: new Map([...have, ["labels.language", "Langue"], ["labels.chooseLanguage", "Choisissez votre langue"]]) });
    const back = parseXliff(xml, (id) => units.find((u) => u.id === id)?.kind);
    const fr = applyText(old, back.targets);
    expect(fr.labels?.language).toBe("Langue");
    expect(fr.labels?.chooseLanguage).toBe("Choisissez votre langue");
    expect(fr.labels?.startCourse).toBe("Commencer");
    expect(back.untranslated).toContain("labels.languageProgressDiffers");
  });
});

describe("a phrase in another language", () => {
  it("keeps real language tags, tidied, and nothing else", () => {
    expect(["fr", "FR-ca", " zh-hans ", "gsw"].map(phraseLanguage)).toEqual(["fr", "fr-CA", "zh-Hans", "gsw"]);
    expect(["", null, undefined, "x", "french!", "en_US", '"><script>', "a".repeat(60)].map(phraseLanguage)).toEqual(Array(8).fill(null));
  });
  it("goes to a translator as a code they can move, and comes back exact", () => {
    const body = '<p>A sense of <span lang="fr">déjà <em>vu</em></span>.</p>';
    const c = Course.parse({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "text", content: { body } }] }] });
    const unit = extractText(c, { labels: false }).find((u) => u.text === body)!;
    const xml = buildXliff([unit], { srcLang: "en", trgLang: "de", title: "T", original: "c", targets: new Map([[unit.id, body.replace("A sense of ", "Ein ")]]) });
    // The tag sits in the original data; the text itself only has codes.
    expect(xml.match(/<(source|target)[^>]*>[\s\S]*?<\/\1>/g)!.join("")).not.toContain("span");
    expect(parseXliff(xml, () => "rich").targets.get(unit.id)).toBe(body.replace("A sense of ", "Ein "));
  });
});

describe("phrases in plain text", () => {
  const cut = (text: string, ...phrases: [string, string][]) => splitPhrases(text, phrases.map(([text, lang]) => ({ text, lang }))).map((p) => (p.lang ? `[${p.lang}:${p.text}]` : p.text)).join("");
  it("finds whole words as written, the longest first, wherever they are", () => {
    expect(cut("Hygge at work", ["Hygge", "da"])).toBe("[da:Hygge] at work");
    expect(cut("The mise en place, and mise", ["mise", "fr"], ["mise en place", "fr"])).toBe("The [fr:mise en place], and [fr:mise]");
    expect(cut("Chat, chats, chat's end, a chat", ["chat", "fr"])).toBe("Chat, chats, [fr:chat]'s end, a [fr:chat]");
    expect(cut("Say naïveté", ["naïvet", "fr"])).toBe("Say naïveté");
    expect(cut("学习你好吗", ["你好", "zh"])).toBe("学习[zh:你好]吗");
    expect(cut("(déjà vu)", [" déjà vu ", "FR"])).toBe("([fr:déjà vu])");
  });
  it("leaves the text whole, and ignores entries with no words or no language", () => {
    for (const text of ["", "aa aa aa", "a-b-c déjà", "x"]) expect(splitPhrases(text, [{ text: "aa", lang: "fr" }, { text: "déjà", lang: "fr" }]).map((p) => p.text).join("")).toBe(text);
    expect(cut("Plain title", ["", "fr"], ["Plain", ""], ["title", "nope!"])).toBe("Plain title");
  });
  it("aren't offered for translation", () => {
    const c = Course.parse({ id: "c", title: "Hygge at work", phrases: [{ id: "p", text: "Hygge", lang: "da" }], lessons: [{ id: "l", title: "L", blocks: [] }] });
    expect(extractText(c, { labels: false }).map((u) => u.text)).toEqual(["Hygge at work", "L"]);
  });
});

it("a course's language is always one browsers know: anything else would stop the course from opening", async () => {
  const { Course } = await import("./course.ts");
  const locale = (v?: string) => Course.parse({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [] }], ...(v !== undefined && { locale: v }) }).locale;
  expect([locale(), locale("fr-ca"), locale("ar"), locale("zh-Hans")]).toEqual(["en", "fr-CA", "ar", "zh-Hans"]);
  for (const bad of ["", "not a language", "<script>", "en_US!", "x".repeat(500)]) expect(() => new Intl.NumberFormat(locale(bad))).not.toThrow();
});
