import { describe, expect, it } from "vitest";
import { linkProps } from "./links.ts";

describe("where a button's or picture's link goes", () => {
  const url = "https://example.com/a";
  it("opens a website in a new tab unless it says otherwise", () => {
    expect(linkProps({ kind: "url", url })).toEqual({ href: url, target: "_blank", rel: "noopener noreferrer" });
    expect(linkProps({ kind: "url", url, opens: "nonsense" })).toEqual({ href: url, target: "_blank", rel: "noopener noreferrer" });
  });
  it("opens a window of its own, or takes the course's place", () => {
    expect(linkProps({ kind: "url", url, opens: "window" })).toMatchObject({ target: "_blank", "data-open": "window" });
    expect(linkProps({ kind: "url", url, opens: "same" })).toMatchObject({ target: "_top", "data-open": "same" });
  });
  it("starts an email without a new tab", () => expect(linkProps({ kind: "email", email: "a@b.co", opens: "window" })).toEqual({ href: "mailto:a@b.co" }));
  it("has no link without a real address", () => {
    for (const a of [{ kind: "url" }, { kind: "url", url: "javascript:alert(1)" }, { kind: "url", url: "example.com" }, { kind: "email" }, { kind: "lesson", url }, { kind: "seek", url }]) expect(linkProps(a)).toBeNull();
  });
});
