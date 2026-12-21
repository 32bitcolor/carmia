import { describe, expect, it } from "vitest";
import type { CaptureOp } from "@carmia/capture";
import { editChain, type V } from "./capture-chain";

const op = (id: string): CaptureOp => ({ op: "HIDE", id, hidden: true });
const v = (n: number, source: string, htmlKey: string, ops: CaptureOp[] = [], baseKey: string | null = null): V => ({ n, source, htmlKey, baseKey, ops });

describe("editChain", () => {
  it("collects every edit since the capture, in order", () => {
    const vs = [v(1, "capture", "a"), v(2, "edit", "b", [op("1")]), v(3, "edit", "c", [op("2"), op("3")])];
    expect(editChain(vs, 3)).toEqual({ baseKey: "a", ops: [op("1"), op("2"), op("3")] });
    expect(editChain(vs, 1)).toEqual({ baseKey: "a", ops: [] });
  });
  it("starts again at a recapture: its screen as taken, and the edits it carried", () => {
    const vs = [v(1, "capture", "a"), v(2, "edit", "b", [op("1")]), v(3, "recapture", "c", [op("9")], "raw"), v(4, "edit", "d", [op("10")])];
    expect(editChain(vs, 4)).toEqual({ baseKey: "raw", ops: [op("9"), op("10")] });
  });
  it("follows a restore to the version it copied", () => {
    const vs = [v(1, "capture", "a"), v(2, "edit", "b", [op("1")]), v(3, "edit", "c", [op("2")]), v(4, "restore", "b"), v(5, "edit", "e", [op("5")])];
    expect(editChain(vs, 5)).toEqual({ baseKey: "a", ops: [op("1"), op("5")] });
    // Restoring the original capture: no edits.
    expect(editChain([...vs, v(6, "restore", "a")], 6)).toEqual({ baseKey: "a", ops: [] });
  });
});
