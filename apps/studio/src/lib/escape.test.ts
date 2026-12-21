import { describe, expect, it } from "vitest";
import { escapeHtml, textToParagraphs } from "./escape";

describe("escapeHtml", () => {
  it("escapes &, < and >, and & first", () => {
    expect(escapeHtml(`a & b <i>"x"</i> &amp;`)).toBe(`a &amp; b &lt;i&gt;"x"&lt;/i&gt; &amp;amp;`);
  });
});

describe("textToParagraphs", () => {
  it("makes a paragraph per blank-line-separated block, <br> for single newlines, escaped", () => {
    expect(textToParagraphs("One\nline two\n\n\n  Two <b>  \n\n")).toBe("<p>One<br>line two</p><p>Two &lt;b&gt;</p>");
  });
  it("is empty for blank text", () => {
    expect(textToParagraphs(" \n \n")).toBe("");
  });
});
