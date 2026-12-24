import { describe, expect, it } from "vitest";
import { cellHtml, parseCells, parseDelimited } from "./table-cells";

describe("cells from a spreadsheet", () => {
  it("reads tabs, and commas when there are none", () => {
    expect(parseCells("Plan\tUsers\r\nTeam\tUp to 1,000\r\n")).toEqual([["Plan", "Users"], ["Team", "Up to 1,000"]]);
    expect(parseCells("Plan,Users\n\nTeam,100")).toEqual([["Plan", "Users"], ["Team", "100"]]);
  });
  it("keeps separators, line breaks and quotes inside a quoted cell", () => {
    expect(parseCells('"Smith, Ana","She said ""yes"""\nBo,"two\nlines"')).toEqual([["Smith, Ana", 'She said "yes"'], ["Bo", "two\nlines"]]);
  });
  it("takes inch marks and a stray quote as they are", () => {
    expect(parseDelimited('13" laptop\tyes', "\t")).toEqual([['13" laptop', "yes"]]);
    expect(parseDelimited('"odd\tone', "\t")).toEqual([['"odd', "one"]]);
  });
  it("keeps empty cells in place", () => expect(parseDelimited("a\t\tc\n\tb\t", "\t")).toEqual([["a", "", "c"], ["", "b", ""]]));
  it("makes safe text, a paragraph a line", () => expect(cellHtml("a < b\n\nc & d")).toBe("<p>a &lt; b</p><p>c &amp; d</p>"));
});
