import { describe, expect, it } from "vitest";
import { hasMarkup, hexColor, letterCss, letterStyle, paragraphCss, paragraphStyle, plainWords, textColors } from "./text-style.ts";

describe("text formatting", () => {
  it("reads what authors' tools write, and writes it one way", () => {
    expect(letterCss(letterStyle("COLOR: rgb(255, 0, 0); font-size:18pt; letter-spacing: 1.2px"))).toBe("color: #ff0000; font-size: 24px; letter-spacing: 1px");
    expect(letterCss(letterStyle("background: #FF0; font-family: heading"))).toBe("background-color: #ffff00; font-family: heading");
    expect(letterStyle("font-size: 2rem", 10).size).toBe(20);
    expect(paragraphCss(paragraphStyle("text-align:center;line-height:1.6;padding-left: 80px"))).toBe("text-align: center; line-height: 1.5; margin-left: 4em");
    expect(paragraphStyle("line-height: 150%")).toEqual({ lineHeight: 1.5 });
  });
  it("lets nothing else through, whatever it's dressed as", () => {
    for (const bad of ["color: url(https://x.test/a)", "color: expression(alert(1))", "color: var(--x)", "font-size: calc(1px*999)", "background: url(javascript:alert(1))", "position: fixed; inset: 0", "font-family: Comic Sans", "color: #ff00001", "color: rgba(0,0,0,0)", "color: constructor", "font-size: 1e9px", "letter-spacing: 0px"]) expect(letterStyle(bad), bad).toEqual({});
    expect(letterStyle("font-size: 9999px").size).toBe(120);
    for (const bad of ["text-align: start;position:absolute", "margin-left: -50em", "margin-left: 100vw", "line-height: 0"]) expect(paragraphStyle(bad), bad).toEqual({});
    expect(paragraphStyle("margin-left: 999em")).toEqual({ indent: 6 });
    expect(hexColor("")).toBeNull();
  });
  it("finds the colors a course's text uses", () => {
    const course = { a: '<p><span style="color: #cc0000; font-size: 20px">x</span></p>', b: ['<span lang="fr" style="background-color: #ffee00">y</span>'], c: '<p style="text-align: center">' };
    expect(textColors(JSON.stringify(course))).toEqual({ ink: ["#cc0000"], highlight: ["#ffee00"] });
  });
  it("tells formatted words from ordinary ones", () => {
    for (const s of ["Q&A", "a < b", "x<y and y>z", "Use <html> tags", ""]) expect(hasMarkup(s), s).toBe(false);
    expect(plainWords("Q&A < R")).toBe("Q&A < R");
    expect(plainWords('The <span style="color: #cc0000">big</span> Q&amp;A<br>today')).toBe("The big Q&A today");
  });
});
