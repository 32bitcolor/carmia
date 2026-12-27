import { describe, expect, it } from "vitest";
import { loaderHtml } from "./live-loader";

const page = (over = {}) => loaderHtml({ title: 'A "great" <b>course</b> & more', token: "tok", kind: "share link", config: { standard: "web", note: "</script><script>alert(1)</script>" }, ...over });

describe("the loader page", () => {
  it("can't be broken out of by a title or a setting", () => {
    const html = page();
    expect(html).toContain("<title>A &#34;great&#34; &#60;b&#62;course&#60;/b&#62; &#38; more</title>");
    expect(html).not.toContain("alert(1)</script>");
    expect(html.match(/<script/g)).toHaveLength(2);
    expect(html).toContain('.replace(/</g, "\\\\u003c")');
  });
  it("sends the visitor's cookies here, and never from an LMS", () => {
    expect(page()).toContain('credentials: "same-origin"');
    expect(page()).toContain('content="noindex"');
    const lms = page({ elsewhere: true, offline: "Loaded from learn.example.com." });
    expect(lms).toContain('credentials: "omit"');
    expect(lms).toContain("Loaded from learn.example.com.");
    expect(lms).not.toContain("noindex");
  });
  it("lets its own script run under a page's policy, and code blocks in their own page; an LMS's page has neither", () => {
    const html = page({ nonce: "abc+/=" });
    expect(html).toMatch(/<script nonce="abc\+\/(=|&#61;)">\s*\(function/);
    expect(html).toContain('<meta name="cf-code-frame" content="/code-frame.html" />');
    expect(page({ elsewhere: true })).not.toMatch(/nonce|cf-code-frame/);
  });
  it("is a script that parses", () => {
    const js = page().match(/<script>([\s\S]*?)<\/script>/)![1]!;
    expect(() => new Function(js)).not.toThrow();
  });
});
