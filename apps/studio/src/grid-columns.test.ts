import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// "grid sm:grid-cols-2" has no columns on a phone, so its one column grows to fit the longest unbroken line:
// a long course title made the whole page wider than the screen. "grid-cols-1" keeps it to the space there is.
test("every grid with columns from a breakpoint up has one on a phone too", () => {
  const src = import.meta.dirname;
  const found: string[] = [];
  for (const f of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx")))
    readFileSync(join(src, f), "utf8").split("\n").forEach((line, i) => {
      for (const m of line.matchAll(/(["'`])((?:(?!\1).)*)\1/g)) {
        const c = m[2]!.split(/\s+/);
        if (c.includes("grid") && c.some((x) => /^(sm|md|lg|xl|2xl):grid-cols-/.test(x)) && !c.some((x) => x.startsWith("grid-cols-"))) found.push(`${f}:${i + 1}`);
      }
    });
  expect(found).toEqual([]);
});
