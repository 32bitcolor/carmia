import { describe, expect, it } from "vitest";
import { aspectRatio, captureBlockedReason, parseDomains } from "./policy";

describe("capture policy", () => {
  it("parses what people type", () => {
    expect(parseDomains("https://App.Example.com/path, *.corp.io\nfoo.org; bad host")).toEqual(["app.example.com", "corp.io", "foo.org", "bad", "host"]);
    expect(parseDomains(["a.com", "a.com", "localhost:3000"])).toEqual(["a.com", "localhost"]);
  });
  it("blocks and allows by host, subdomains included", () => {
    const p = { allow: ["example.com"], block: ["admin.example.com"] };
    expect(captureBlockedReason("https://app.example.com/x", p)).toBeNull();
    expect(captureBlockedReason("https://example.com", p)).toBeNull();
    expect(captureBlockedReason("https://admin.example.com/", p)).toMatch(/doesn't allow/);
    expect(captureBlockedReason("https://notexample.com/", p)).toMatch(/isn't on/);
    expect(captureBlockedReason("https://other.org/", { allow: [], block: [] })).toBeNull();
    expect(captureBlockedReason("http://127.0.0.1:8080/", { allow: [], block: ["127.0.0.1"] })).toMatch(/doesn't allow/);
    expect(captureBlockedReason("nonsense", { allow: [], block: [] })).toMatch(/can be captured/);
  });
  it("names aspect ratios", () => {
    expect(aspectRatio(1280, 800)).toBe("16:10");
    expect(aspectRatio(1920, 1080)).toBe("16:9");
    expect(aspectRatio(1440, 900)).toBe("16:10");
    expect(aspectRatio(1000, 1000)).toBe("1:1");
  });
});
