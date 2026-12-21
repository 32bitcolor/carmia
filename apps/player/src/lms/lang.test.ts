import { afterEach, describe, expect, it } from "vitest";
import { setContentLanguage, xapiTag } from "./lang.ts";
import { xapiSurveyStatement } from "./survey.ts";
import { interactionActivity, lessonActivity, verb } from "./xapi.ts";

const q = { kind: "single", questionId: "q1", text: "Quelle est la bonne réponse ?", answer: ["a"], correct: true, correctAnswer: ["a"], itemIds: ["a", "b"], choices: [{ id: "a", text: "Celle-ci" }, { id: "b", text: "Celle-là" }], latencyMs: 10 } as never;

describe("xAPI language maps follow the course's language", () => {
  afterEach(() => setContentLanguage(undefined));
  it("an English course keeps en-US, as statements always had", () => {
    expect(xapiTag("en")).toBe("en-US");
    expect(xapiTag(undefined)).toBe("en-US");
    expect(xapiTag("en-GB")).toBe("en-GB");
    setContentLanguage("en");
    expect(interactionActivity(q, "https://x").definition.name).toEqual({ "en-US": "Quelle est la bonne réponse ?" });
  });
  it("a French course tags question text, choices, lessons and surveys as fr; verbs stay English", () => {
    setContentLanguage("fr");
    const def = interactionActivity(q, "https://x").definition as { name: object; choices: { description: object }[] };
    expect(def.name).toEqual({ fr: "Quelle est la bonne réponse ?" });
    expect(def.choices[0]!.description).toEqual({ fr: "Celle-ci" });
    expect(lessonActivity("https://x", "l1", "Leçon").definition.name).toEqual({ fr: "Leçon" });
    const s = xapiSurveyStatement({ questionId: "s", kind: "choice", prompt: "Utile ?", value: "a", choices: [{ id: "a", text: "Oui" }] } as never, "https://x");
    expect((s.object.definition as { name: object }).name).toEqual({ fr: "Utile ?" });
    expect(verb("answered").display).toEqual({ "en-US": "answered" });
  });
});
