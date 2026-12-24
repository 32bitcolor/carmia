import { expect, it } from "vitest";
import { RateLimit } from "./rate-limit";

it("allows so many in the window, per network, then again once it has passed", () => {
  const l = new RateLimit(2, 1000);
  expect([l.take("a", 0), l.take("a", 10), l.take("a", 20), l.take("b", 20)]).toEqual([true, true, false, true]);
  expect(l.take("a", 1005)).toBe(true); // the first has aged out
  expect(l.take("a", 1006)).toBe(false);
});
it("doesn't grow without end", () => {
  const l = new RateLimit(1, 1000, 100);
  for (let i = 0; i < 5000; i++) l.take(`n${i}`, 1);
  expect((l as unknown as { seen: Map<string, unknown> }).seen.size).toBeLessThanOrEqual(100);
});
