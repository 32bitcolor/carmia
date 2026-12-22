import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// Blurring what's behind an element runs WebKit (Safari's engine) out of memory once a page has a couple of
// dozen of them, and keeps it redrawing with only one the size of the window. See "Other browsers" in docs/DEVELOPING.md.
test.each(["apps/studio/src", "packages/blocks/src"])("nothing in %s blurs what's behind it", (dir) => {
  const src = join(import.meta.dirname, "../../..", dir);
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes(".test."));
  expect(files.length).toBeGreaterThan(5);
  expect(files.filter((f) => /backdrop-blur|backdrop-filter|backdropFilter/.test(readFileSync(join(src, f), "utf8")))).toEqual([]);
});
