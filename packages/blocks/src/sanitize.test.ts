import { describe, expect, it } from "vitest";
import { sanitize } from "./core.tsx";

describe("sanitize without a DOM (server render)", () => {
  it("never leaves anything the browser could complete into a tag", () => {
    for (const html of ["<img src=x onerror=alert(1) ", "<p>Hi</p><img src=x onerror=alert(1)//", "<<b>script>alert(1)<</b>/script>", "<svg onload=alert(1)"]) {
      expect(sanitize(html), html).not.toMatch(/</);
    }
  });
  it("keeps the text", () => {
    expect(sanitize("<p>Hello <strong>there</strong></p>")).toBe("Hello there");
  });
});
