import { describe, expect, it } from "vitest";
import { findLanguages, languages } from "./languages";

describe("findLanguages", () => {
  it("puts the code, then names that start with it, first", () => {
    expect(findLanguages("fr").map((l) => l.name).slice(0, 2)).toEqual(["French", "Afrikaans"]);
    expect(findLanguages("ger")[0]!.code).toBe("de");
    expect(findLanguages("").length).toBe(languages().length);
  });
  it("takes any real language by its code, and nothing else", () => {
    expect(findLanguages("fr-ca")).toEqual([{ code: "fr-CA", name: "Canadian French" }]);
    expect(findLanguages("gsw")[0]!.code).toBe("gsw");
    expect(findLanguages("qzz")).toEqual([]);
    expect(findLanguages("not a language")).toEqual([]);
  });
});
