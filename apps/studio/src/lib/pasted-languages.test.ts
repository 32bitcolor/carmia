import { describe, expect, it } from "vitest";
import { withoutPastedLanguages } from "./pasted-languages";

describe("withoutPastedLanguages", () => {
  it("drops the languages Word and web pages put on everything", () => {
    expect(withoutPastedLanguages('<p class=MsoNormal lang=EN-US><span lang="DE" style="color:red">Hello</span> <b xml:lang=\'fr\'>you</b></p>')).toBe('<p class=MsoNormal><span style="color:red">Hello</span> <b>you</b></p>');
  });
  it("leaves words that only look like one, and marks copied from an editor", () => {
    expect(withoutPastedLanguages('<p>Set lang="fr" on it</p>')).toBe('<p>Set lang="fr" on it</p>');
    const own = '<p data-pm-slice="1 1 []"><span lang="fr">déjà vu</span></p>';
    expect(withoutPastedLanguages(own)).toBe(own);
  });
});
