import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { STORYLINE_MESSAGE as PLAYER } from "../../../../packages/blocks/src/media-extra.tsx";
import { BRIDGE_JS, STORYLINE_MESSAGE, injectBridge } from "./storyline-bridge";

/** The bridge in a fake frame: window.parent records what it's sent; timers run on demand. */
function frame() {
  const posted: unknown[] = [];
  const timers: (() => void)[] = [];
  const top = { postMessage: (m: unknown) => posted.push(JSON.parse(JSON.stringify(m))) } as Record<string, unknown>;
  top.parent = top;
  const win: Record<string, unknown> = { parent: top, addEventListener: () => {} };
  runInNewContext(BRIDGE_JS, { window: win, setTimeout: (f: () => void) => (timers.push(f), timers.length), clearTimeout: () => {}, JSON, Math, parseFloat, parseInt, String, isNaN });
  const flush = () => timers.splice(0).forEach((f) => f());
  return { win: win as Record<string, Record<string, (...a: string[]) => string>>, posted, flush };
}

describe("Storyline bridge", () => {
  it("uses the same message type as the player", () => expect(STORYLINE_MESSAGE).toBe(PLAYER));

  it("SCORM 1.2: answers Storyline's start-up reads and relays status and score (scaled by min/max)", () => {
    const { win, posted, flush } = frame();
    const api = win.API!;
    expect(api.LMSInitialize!("")).toBe("true");
    expect(api.LMSGetValue!("cmi.core.lesson_status")).toBe("not attempted");
    expect(api.LMSGetValue!("cmi.core.entry")).toBe("ab-initio");
    expect(api.LMSGetValue!("cmi.suspend_data")).toBe("");
    api.LMSSetValue!("cmi.core.lesson_status", "incomplete");
    flush();
    expect(posted).toEqual([]); // nothing to report yet
    api.LMSSetValue!("cmi.core.score.raw", "8");
    api.LMSSetValue!("cmi.core.score.min", "0");
    api.LMSSetValue!("cmi.core.score.max", "10");
    api.LMSSetValue!("cmi.core.lesson_status", "passed");
    api.LMSCommit!("");
    expect(posted).toEqual([{ type: STORYLINE_MESSAGE, completed: true, success: "passed", score: 80 }]);
    api.LMSFinish!("");
    expect(posted).toHaveLength(1); // unchanged results aren't sent twice
  });

  it("SCORM 2004: completion and success are separate; scaled score wins", () => {
    const { win, posted } = frame();
    const api = win.API_1484_11!;
    expect(api.Initialize!("")).toBe("true");
    expect(api.GetValue!("cmi.completion_status")).toBe("unknown");
    api.SetValue!("cmi.interactions.0.id", "q1");
    expect(api.GetValue!("cmi.interactions._count")).toBe("1");
    api.SetValue!("cmi.score.raw", "3");
    api.SetValue!("cmi.score.scaled", "0.3");
    api.SetValue!("cmi.completion_status", "completed");
    api.SetValue!("cmi.success_status", "failed");
    api.Terminate!("");
    expect(posted).toEqual([{ type: STORYLINE_MESSAGE, completed: true, success: "failed", score: 30 }]);
  });

  it("goes in first, once", () => {
    const page = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><script src="lms/scormdriver.js"></script></head><body></body></html>';
    const out = injectBridge(page);
    expect(out.indexOf("data-cf-storyline-bridge")).toBeLessThan(out.indexOf("scormdriver"));
    expect(out.indexOf("<head>")).toBeLessThan(out.indexOf("data-cf-storyline-bridge"));
    expect(injectBridge(out)).toBe(out);
    expect(injectBridge("<p>no head</p>").startsWith("<script data-cf-storyline-bridge>")).toBe(true);
    expect(BRIDGE_JS).not.toContain("</script");
  });
});
