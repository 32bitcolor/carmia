import { describe, expect, it } from "vitest";
import { isPage, pagePolicy } from "./page-policy";

describe("the studio's page policy", () => {
  it("runs only this page's scripts", () => {
    const scripts = pagePolicy("abc", false).split("; ").find((d) => d.startsWith("script-src"))!;
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toMatch(/unsafe/);
    expect(pagePolicy("abc", true)).toContain("'unsafe-eval'");
  });
  it("leaves routes that write their own HTML alone", () => {
    for (const p of ["/", "/login", "/courses/x", "/settings/account", "/sso-help", "/help/api"]) expect(isPage(p), p).toBe(true);
    for (const p of ["/api/health", "/s/token", "/auth/sso/x", "/e2e/portal"]) expect(isPage(p), p).toBe(false);
  });
});
