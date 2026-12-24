import { describe, expect, it } from "vitest";
import { IP_LIMIT, LoginThrottle, WINDOW_MS } from "./login-throttle";

describe("LoginThrottle", () => {
  it("locks one email after the organization's limit, and a success clears it", () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 5; i++) t.fail("a@x.com", "1.1.1.1", 1000);
    expect(t.blocked("a@x.com", "2.2.2.2", 5, 1000)).toBe("email");
    expect(t.blocked("b@x.com", "1.1.1.1", 5, 1000)).toBeNull();
    t.succeed("a@x.com");
    expect(t.blocked("a@x.com", "2.2.2.2", 5, 1000)).toBeNull();
  });
  it("stops one IP spraying many accounts, even with the email lockout off", () => {
    const t = new LoginThrottle();
    for (let i = 0; i < IP_LIMIT; i++) t.fail(`user${i}@x.com`, "9.9.9.9", 1000);
    expect(t.blocked("someone@x.com", "9.9.9.9", 0, 1000)).toBe("ip");
    expect(t.blocked("someone@x.com", "8.8.8.8", 0, 1000)).toBeNull();
  });
  it("forgets failures after the window", () => {
    const t = new LoginThrottle();
    for (let i = 0; i < IP_LIMIT; i++) t.fail(`u${i}@x.com`, "9.9.9.9", 1000);
    expect(t.blocked("u0@x.com", "9.9.9.9", 3, 1000 + WINDOW_MS + 1)).toBeNull();
  });
  it("stays bounded under a flood of made-up emails", () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 50_000; i++) t.fail(`flood${i}@x.com`, `10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, 1000);
    expect(t.size.emails).toBeLessThanOrEqual(20_000);
    expect(t.size.ips).toBeLessThanOrEqual(20_000);
  });
  it("counts a password while it's being checked, so a burst at once can't get past the limit", () => {
    const t = new LoginThrottle();
    const burst = Array.from({ length: 500 }, () => t.attempt("a@x.com", "1.1.1.1", 10, 1000));
    expect(burst.filter((x) => typeof x === "object")).toHaveLength(10);
  });
  it("a right password doesn't count, and leaves the wrong ones counted", () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 100; i++) {
      const a = t.attempt("a@x.com", "1.1.1.1", 5, 1000);
      if (typeof a === "string") throw new Error(a);
      a.right();
    }
    for (let i = 0; i < 4; i++) t.attempt("a@x.com", "1.1.1.1", 5, 1000);
    const fifth = t.attempt("a@x.com", "1.1.1.1", 5, 1000);
    expect(fifth).toMatchObject({ failures: 5 });
    expect(t.attempt("a@x.com", "2.2.2.2", 5, 1000)).toBe("email");
  });
});
