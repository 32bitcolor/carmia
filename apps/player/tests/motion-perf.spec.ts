import { expect, test } from "@playwright/test";

// Motion performance gate (MOTION-SPEC §6): smooth scrolling with all entrances,
// parallax and count-ups running, on a 4×-throttled CPU.
// Headless Chromium uses software rendering, so this is a conservative proxy:
// it guards against regressions (layout thrash, too many simultaneous animations),
// not exact device frame rates.
const P95_BUDGET_MS = 20; // 60fps frame = 16.7ms; allow headroom for software rendering
const JANK_BUDGET = 0.05; // at most 5% of frames over 33ms (a visibly dropped frame)

for (const lesson of ["l1", "l2"])
  test(`motion perf: lesson ${lesson}, 4× CPU throttle`, async ({ page }) => {
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`/#/lesson/${lesson}`);
    await page.waitForTimeout(800);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    await page.evaluate(() => {
      const w = window as unknown as { __frames: number[] };
      w.__frames = [];
      let last = performance.now();
      const tick = (t: number) => {
        w.__frames.push(t - last);
        last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, 220);
      await page.waitForTimeout(90);
    }
    await page.waitForTimeout(600);
    const frames = await page.evaluate(() => (window as unknown as { __frames: number[] }).__frames.slice(2));
    const sorted = [...frames].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
    const jank = frames.filter((f) => f > 33).length / frames.length;
    console.log(`${lesson}: ${frames.length} frames, median ${sorted[Math.floor(sorted.length / 2)]!.toFixed(1)}ms, p95 ${p95.toFixed(1)}ms, jank ${(jank * 100).toFixed(1)}%`);
    expect(p95).toBeLessThan(P95_BUDGET_MS);
    expect(jank).toBeLessThan(JANK_BUDGET);
  });
