import { expect, it } from "vitest";
import { safeHref } from "./href.ts";

it("opens web pages and the course's own files, and nothing that is code", () => {
  for (const ok of ["https://example.com/a?b=c:d", "http://x.test", "/assets/a.pdf", "assets/a b.pdf", "./x/index.html", "a.pdf#page=2", "blob:https://x/1"]) expect(safeHref(ok), ok).toBe(ok);
  for (const bad of ["javascript:alert(1)", " JavaScript:alert(1)", "java\nscript:alert(1)", "java\tscript:x", "\u0001javascript:x", "data:text/html,<script>", "vbscript:x", "", undefined, null]) expect(safeHref(bad), String(bad)).toBeUndefined();
});
