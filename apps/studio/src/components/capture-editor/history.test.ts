import { describe, expect, it } from "vitest";
import type { CaptureOp } from "@carmia/capture";
import { COALESCE_MS, coalesceKey, describeOp, emptyHistory, push, redo, undo } from "./history";
import { detectDate, toHex } from "./dom";
import { hexToRgb, textPattern } from "./engine";

const hide: CaptureOp = { op: "HIDE", id: "4", hidden: true };
const red: CaptureOp = { op: "STYLE", id: "7", set: [{ property: "color", value: "red" }] };
const blue: CaptureOp = { op: "STYLE", id: "7", set: [{ property: "color", value: "blue" }] };

describe("capture editor history", () => {
  it("pushes, undoes and redoes", () => {
    let [h] = push(emptyHistory(), hide, 0);
    [h] = push(h, red, 10_000);
    expect(h.ops).toEqual([hide, red]);
    const u = undo(h)!;
    expect(u[0].ops).toEqual([hide]);
    expect(u[0].redo).toEqual([red]);
    expect(u[1]).toEqual({ kind: "rebuild" });
    const r = redo(u[0])!;
    expect(r[0].ops).toEqual([hide, red]);
    expect(r[0].redo).toEqual([]);
    expect(r[1]).toEqual({ kind: "append", op: red });
  });

  it("a new edit clears redo", () => {
    let [h] = push(emptyHistory(), hide, 0);
    h = undo(h)![0];
    expect(h.redo.length).toBe(1);
    [h] = push(h, red, 10_000);
    expect(h.redo).toEqual([]);
    expect(redo(h)).toBeNull();
  });

  it("nothing to undo or redo", () => {
    expect(undo(emptyHistory())).toBeNull();
    expect(redo(emptyHistory())).toBeNull();
  });

  it("coalesces a drag into one step", () => {
    let [h, c] = push(emptyHistory(), red, 1000);
    expect(c.kind).toBe("append");
    [h, c] = push(h, blue, 1000 + COALESCE_MS - 1);
    expect(c.kind).toBe("replaceLast");
    expect(h.ops).toEqual([blue]);
    // Too late, a different element, or coalescing off: separate steps.
    [h] = push(h, red, 1000 + COALESCE_MS * 3);
    expect(h.ops.length).toBe(2);
    [h] = push(h, { ...blue, id: "8" }, 1000 + COALESCE_MS * 3 + 1);
    expect(h.ops.length).toBe(3);
    [h] = push(h, { ...blue, id: "8" }, 1000 + COALESCE_MS * 3 + 2, false);
    expect(h.ops.length).toBe(4);
  });

  it("never coalesces structural ops", () => {
    expect(coalesceKey(hide)).toBeNull();
    expect(coalesceKey({ op: "DELETE", id: "1" })).toBeNull();
    let [h] = push(emptyHistory(), { op: "DELETE", id: "1" }, 0);
    [h] = push(h, { op: "DELETE", id: "1" }, 1);
    expect(h.ops.length).toBe(2);
  });

  it("undo after coalescing removes the whole drag", () => {
    let [h] = push(emptyHistory(), hide, 0);
    [h] = push(h, { op: "BLUR", id: "4", px: 3 }, 5000);
    [h] = push(h, { op: "BLUR", id: "4", px: 9 }, 5100);
    [h] = push(h, { op: "BLUR", id: "4", px: 14 }, 5200);
    expect(undo(h)![0].ops).toEqual([hide]);
  });

  it("describes every op", () => {
    expect(describeOp(hide)).toBe("Hid an element");
    expect(describeOp({ op: "FIND_REPLACE", kind: "text", find: "Acme", replace: "Initech" })).toBe("Replaced “Acme” everywhere");
  });
});

describe("capture editor helpers", () => {
  it("finds dates and their format", () => {
    expect(detectDate("Last sign-in Dec 18, 2026 at 4pm")).toEqual({ dateText: "Dec 18, 2026", format: "MMM D, YYYY" });
    expect(detectDate("Due December 18, 2026")).toEqual({ dateText: "December 18, 2026", format: "MMMM D, YYYY" });
    expect(detectDate("Created 2026-12-18")).toEqual({ dateText: "2026-12-18", format: "YYYY-MM-DD" });
    expect(detectDate("on 12/18/2026")).toEqual({ dateText: "12/18/2026", format: "M/D/YYYY" });
    expect(detectDate("no date here")).toBeNull();
  });

  it("normalizes colors", () => {
    expect(toHex("rgb(26, 122, 114)")).toBe("#1a7a72");
    expect(toHex("rgba(0, 0, 0, 0)")).toBeNull();
    expect(toHex("#AABBCC")).toBe("#aabbcc");
    expect(hexToRgb("#fff")).toEqual([255, 255, 255]);
  });

  it("matches text with case and whole-word options", () => {
    expect("Acme acme ACME".match(textPattern("acme", {}))?.length).toBe(3);
    expect("Acme acme ACME".match(textPattern("acme", { matchCase: true }))?.length).toBe(1);
    expect("cat concat cat.".match(textPattern("cat", { wholeWord: true }))?.length).toBe(2);
    expect("a.b axb".match(textPattern("a.b", {}))?.length).toBe(1);
  });
});
