/** Which edits a capture version carries, and the screen they were made on (pure; see capture-recapture.ts). */
import type { CaptureOp } from "@carmia/capture";

export type V = { n: number; source: string; htmlKey: string; baseKey: string | null; ops: unknown };

/**
 * The screen a version's edits were made on (as taken) and those edits, in order: back through edit versions to
 * the capture or recapture they started from. A restore continues the chain of the version it copied.
 */
export function editChain(versions: V[], n: number): { baseKey: string; ops: CaptureOp[] } {
  const byN = new Map(versions.map((v) => [v.n, v]));
  const tail: CaptureOp[][] = [];
  let v = byN.get(n);
  for (let guard = 0; v && guard < 10_000; guard++) {
    const ops = Array.isArray(v.ops) ? (v.ops as CaptureOp[]) : [];
    if (v.source === "capture") return { baseKey: v.htmlKey, ops: tail.reverse().flat() };
    if (v.source === "recapture") return { baseKey: v.baseKey ?? v.htmlKey, ops: [ops, ...tail.reverse()].flat() };
    if (v.source === "restore") {
      // A restore copies an earlier version's page, so it shares its file.
      const key = v.htmlKey;
      const from = versions.filter((x) => x.n < v!.n && x.htmlKey === key && x.source !== "restore").sort((a, b) => a.n - b.n)[0];
      if (!from) return { baseKey: v.htmlKey, ops: tail.reverse().flat() };
      v = from;
      continue;
    }
    tail.push(ops);
    v = byN.get(v.n - 1);
  }
  throw new Error("This capture's history couldn't be followed.");
}

