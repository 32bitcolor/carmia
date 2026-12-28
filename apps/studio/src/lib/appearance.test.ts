import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { asAppearance } from "./appearance";

test("only the two known choices count; anything else follows the device", () => {
  expect(asAppearance("dark")).toBe("dark");
  expect(asAppearance("light")).toBe("light");
  for (const v of [undefined, "", "Dark", "auto", 'dark" onload="x']) expect(asAppearance(v)).toBeUndefined();
});

// A plain white panel is a bright slab in dark mode. Panels are bg-panel; paper that stays white (previews, QR codes)
// is bg-paper. These two draw controls on a stage that is always dark.
const ALWAYS_DARK = ["components/theme/PlayerPreview.tsx", "components/editor/PreviewOverlay.tsx"];

test("no screen has a fixed white background", () => {
  const src = join(import.meta.dirname, "..");
  const found = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith(".tsx") && !ALWAYS_DARK.includes(f))
    .filter((f) => /\bbg-(white|\[#fff(fff)?\])(?![\w/])/i.test(readFileSync(join(src, f), "utf8")));
  expect(found).toEqual([]);
});
