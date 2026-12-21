import { Course } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import { launchLanguage, nativeName, pickLanguage, progressNotIn } from "./languages.ts";
import { decodeState, encodeState } from "./lms/state.ts";
import { startState } from "./lms/tracker.ts";

const course = (tracking: object = {}) => Course.parse({ id: "c", title: "T", tracking, lessons: [{ id: "a", title: "A", blocks: [] }, { id: "b", title: "B", blocks: [] }] });

describe("choosing a language", () => {
  it("matches the exact tag first, then the base language", () => {
    expect(pickLanguage(["en", "fr-CA", "fr", "de"], ["fr-FR", "fr"])).toBe("fr");
    expect(pickLanguage(["en", "fr-CA", "de"], ["fr-FR"])).toBe("fr-CA");
    expect(pickLanguage(["en", "pt-BR"], ["PT-br"])).toBe("pt-BR");
    expect(pickLanguage(["en", "de"], ["ja"])).toBeUndefined();
  });
  it("a ?lang= link wins, then the saved choice; otherwise ask with the browser's language preselected", () => {
    const l = ["en", "fr", "ar"];
    expect(launchLanguage(l, { query: "ar", saved: "fr", browser: ["en"] })).toEqual({ locale: "ar", ask: false });
    expect(launchLanguage(l, { saved: "fr", browser: ["en"] })).toEqual({ locale: "fr", ask: false });
    expect(launchLanguage(l, { browser: ["fr-BE", "en"] })).toEqual({ locale: "fr", ask: true });
    expect(launchLanguage(l, { saved: "de", browser: ["ja"] })).toEqual({ locale: "en", ask: true });
    expect(launchLanguage(["en"], { browser: ["fr"] })).toEqual({ locale: "en", ask: false });
  });
  it("names languages in their own language", () => {
    expect(nativeName("fr")).toBe("Français");
    expect(nativeName("de")).toBe("Deutsch");
    expect(nativeName("zz-invalid-tag-!!")).toBe("zz-invalid-tag-!!");
  });
  it("finds progress another language doesn't have", () => {
    expect(progressNotIn(course(), ["a", "b"])).toEqual([]);
    expect(progressNotIn(course(), ["a", "gone"])).toEqual(["gone"]);
  });
});

describe("the language travels with the progress", () => {
  it("round-trips in suspend data", () => {
    const c = course();
    expect(decodeState(c, encodeState(c, { done: ["a"], quizzes: {}, lang: "fr-CA" }, 4096))!.lang).toBe("fr-CA");
    expect(decodeState(c, encodeState(c, { done: ["a"], quizzes: {} }))!.lang).toBeUndefined();
  });
  it("starting again keeps the language", () => {
    expect(startState(course({ resetOnRelaunch: true }), { done: ["a"], quizzes: {}, lang: "ar" }).state).toEqual({ done: [], quizzes: {}, lang: "ar" });
    expect(startState(course(), { done: ["a"], quizzes: {}, version: 1, lang: "ar" }, { version: 2, reset: true, notify: true }).state).toMatchObject({ done: [], lang: "ar", version: 2 });
  });
});
