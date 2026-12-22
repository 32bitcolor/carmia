import { describe, expect, it } from "vitest";
import { checkCoverage, coursePieces, requiredStatements } from "./coverage";

const SOP = `# Reporting injuries at work

This procedure explains what happens after someone is hurt. It was last reviewed in spring.

## 1. What to do first
1. Make the area safe. Do not move an injured person unless they are in immediate danger.
2. Call the on-site first aider on extension 4410.

## 2. Reporting
All employees must report every injury to their supervisor within 24 hours, however minor.
Supervisors are required to complete form HS-12 and send it to safety@acme.example no later than 3 business days after the incident.
Any injury that needs hospital treatment must be reported to the regulator by the Health and Safety Manager within ten days.

You must never:
- Interview witnesses before the Health and Safety Manager arrives
- Post photographs of the scene on social media

Our canteen is open from 8 until 3.

## 3. If you don't report
Failure to report an injury may lead to disciplinary action.
`;
const piece = (text: string, lessonId = "l1") => ({ lessonId, lessonTitle: "Lesson", blockId: "b1", text });
const find = (r: ReturnType<typeof checkCoverage>, re: RegExp) => r.items.find((i) => re.test(i.statement))!;

describe("requiredStatements", () => {
  const found = requiredStatements(SOP);
  it("finds duties, prohibitions, deadlines, contacts and consequences, under their headings", () => {
    const at = (re: RegExp) => found.find((s) => re.test(s.statement));
    expect(at(/within 24 hours/)).toMatchObject({ section: "2. Reporting" });
    expect(at(/within 24 hours/)!.kinds).toEqual(expect.arrayContaining(["duty", "deadline", "contact"]));
    expect(at(/Do not move/)!.kinds).toContain("prohibition");
    expect(at(/Do not move/)!.kinds).not.toContain("duty");
    expect(at(/disciplinary/)!.kinds).toContain("consequence");
    expect(at(/4410/)!.kinds).toContain("contact");
  });
  it("a list item keeps the line that gives it its force", () => {
    expect(found.map((s) => s.statement)).toContain("You must never: Post photographs of the scene on social media");
  });
  it("leaves out what isn't a requirement", () => {
    const all = found.map((s) => s.statement).join("\n");
    expect(all).not.toMatch(/spring|explains what happens/);
  });
  it("clause numbers aren't figures, and describing someone who doesn't isn't telling them not to", () => {
    const [a, b] = requiredStatements("3.2 Report every concern to Priya within 24 hours.\nA mandatory reporter who does not report may be prosecuted.");
    expect(a!.statement).toBe("Report every concern to Priya within 24 hours.");
    expect(b!.kinds).toContain("consequence");
    expect(b!.kinds).not.toContain("prohibition");
    expect(checkCoverage("3.2 Report every concern to Priya within 24 hours.", [piece("Report every concern to Priya within 24 hours.")]).covered).toBe(1);
  });
  it("copes with one long line, no headings, and nothing at all", () => {
    expect(requiredStatements("Staff must wear a badge. Visitors must sign in at the desk e.g. at reception. Lunch is nice.").map((s) => s.statement)).toEqual(["Staff must wear a badge.", "Visitors must sign in at the desk e.g. at reception."]);
    expect(requiredStatements("")).toEqual([]);
  });
});

describe("checkCoverage", () => {
  const good = [
    piece("If someone is hurt, make the area safe first. Don't move the injured person unless they're in immediate danger. Then call the on-site first aider: extension 4410."),
    piece("Tell your supervisor about every injury, however minor, within twenty-four hours. Report it even if it seems small."),
    piece("Supervisors: complete form HS-12 and send it to safety@acme.example no later than three business days after the incident."),
    piece("If the injury needs hospital treatment, the Health and Safety Manager must report it to the regulator within 10 days."),
    piece("Never interview witnesses before the Health and Safety Manager arrives, and never post photographs of the scene on social media."),
    piece("Not reporting an injury can lead to disciplinary action."),
  ];
  it("a course that says it all, in its own words, has nothing missing", () => {
    const r = checkCoverage(SOP, good);
    expect(r.items.filter((i) => i.status !== "covered").map((i) => [i.statement, i.reason])).toEqual([]);
  });
  it("names what was dropped, first", () => {
    const r = checkCoverage(SOP, good.filter((p) => !/regulator/.test(p.text)));
    expect(r.missing + r.partly).toBeGreaterThan(0);
    expect(r.items[0]!.statement).toMatch(/regulator/);
  });
  it("a wrong figure is caught, however close the words are", () => {
    const r = checkCoverage(SOP, good.map((p) => ({ ...p, text: p.text.replace("twenty-four hours", "48 hours") })));
    expect(find(r, /within 24 hours/)).toMatchObject({ status: "partly", reason: expect.stringContaining("“24”"), closest: { text: expect.stringContaining("48 hours") } });
  });
  it("so is a wrong email address", () => {
    const r = checkCoverage(SOP, good.map((p) => ({ ...p, text: p.text.replace("safety@acme.example", "hr@acme.example") })));
    expect(find(r, /HS-12/)).toMatchObject({ status: "partly", reason: expect.stringContaining("safety@acme.example") });
  });
  it("saying to do what the source forbids isn't covering it", () => {
    const r = checkCoverage("Staff must not share passwords with colleagues.", [piece("Share passwords with colleagues when they ask.")]);
    expect(r.items[0]).toMatchObject({ status: "partly", reason: expect.stringMatching(/says not to/) });
  });
  it("reads any language's figures and addresses", () => {
    const r = checkCoverage("Meldungen innerhalb von 24 Stunden an sicherheit@beispiel.de senden.", [piece("Senden Sie Ihre Meldung an info@beispiel.de.")]);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]!.status).not.toBe("covered");
  });
  it("an empty course misses everything; a source with no requirements asks for nothing", () => {
    expect(checkCoverage(SOP, []).covered).toBe(0);
    expect(checkCoverage("Our history began in a small shed.", good)).toMatchObject({ total: 0, items: [] });
  });
  it("is quick on a long policy", () => {
    const long = Array.from({ length: 1500 }, (_, i) => `Team ${i} must file report ${i * 7} within ${(i % 30) + 2} days to office ${i}.`).join("\n");
    const course = Array.from({ length: 300 }, (_, i) => piece(`Team ${i} files report ${i * 7} within ${(i % 30) + 2} days. `.repeat(3)));
    const t = Date.now();
    checkCoverage(long, course);
    expect(Date.now() - t).toBeLessThan(4000);
  });
});

describe("coursePieces", () => {
  it("reads what learners read, not wrong answers, addresses or settings", () => {
    const p = coursePieces({
      title: "T",
      lessons: [
        { id: "l1", title: "One", blocks: [{ id: "b1", type: "text", content: { html: "<p>Report it <strong>within 24 hours</strong>.</p><ul><li>To HR</li></ul>", image: { src: "/assets/a.png", alt: "The form" } } }, { id: "b2", type: "knowledge-check", content: { question: "How soon?", choices: [{ id: "a", text: "Within 24 hours", correct: true }, { id: "b", text: "Within 90 days", correct: false }] } }] },
        { id: "q", title: "Quiz", quiz: { passingScore: 80, questions: [{ id: "x", question: "Who do you tell?" }] } },
      ],
    });
    expect(p.map((x) => x.blockId ?? x.lessonId)).toEqual(["b1", "b2", "q"]);
    expect(p[0]!.text).toMatch(/Report it within 24 hours\..*To HR.*The form/);
    expect(p[1]!.text).toContain("Within 24 hours");
    expect(JSON.stringify(p)).not.toMatch(/90 days|assets|<p>/);
  });
});
