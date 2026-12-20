import { describe, expect, it } from "vitest";
import { hashPassword, IDLE_MS, LoginLimiter, MAX_MS, parseCookies, sameOrigin, sessionCookie, Sessions, tokenMatches, validHash, verifyPassword } from "./auth.ts";

describe("operator password", () => {
  it("hashes without `$` (safe in a compose .env) and verifies", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h).toMatch(/^scrypt:32768:8:1:[\w-]+:[\w-]+$/);
    expect(h).not.toContain("$");
    expect(validHash(h)).toBe(true);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("correct horse batterY", h)).toBe(false);
    expect(await verifyPassword("", h)).toBe(false);
  });
  it("salts every hash", async () => {
    expect(await hashPassword("same password here")).not.toBe(await hashPassword("same password here"));
  });
  it("refuses short passwords and malformed or weak hashes", async () => {
    await expect(hashPassword("short")).rejects.toThrow(/12 characters/);
    for (const bad of ["", "scrypt$abc$def", "scrypt:1024:8:1:c2FsdA:" + "A".repeat(43), "bcrypt:32768:8:1:a:b", "scrypt:32768:8:1:a:short"]) {
      expect(validHash(bad)).toBe(false);
      expect(await verifyPassword("anything", bad)).toBe(false);
    }
  });
});

describe("sessions", () => {
  it("expire when idle and after the maximum age, and signing in makes a new id", () => {
    let t = 0;
    const s = new Sessions(() => t);
    const pre = s.create(false);
    const authed = s.create(true);
    expect(authed.id).not.toBe(pre.id);
    expect(authed.csrf).not.toBe(pre.csrf);
    expect(s.get(authed.id)?.authed).toBe(true);
    t += IDLE_MS + 1;
    expect(s.get(authed.id)).toBeNull();
    const b = s.create(true);
    for (let i = 0; i < 14; i++) {
      t += IDLE_MS / 2;
      if (t - b.createdAt <= MAX_MS) expect(s.get(b.id)).not.toBeNull();
    }
    expect(s.get(b.id)).toBeNull();
    expect(s.get(undefined)).toBeNull();
    expect(s.get("nope")).toBeNull();
  });
  it("can't be flooded with unused sign-in forms", () => {
    const s = new Sessions();
    const keep = s.create(true);
    for (let i = 0; i < 3000; i++) s.create(false);
    expect(s.size).toBeLessThanOrEqual(1001);
    expect(s.get(keep.id)).not.toBeNull();
  });
});

describe("CSRF", () => {
  it("matches only the exact token", () => {
    expect(tokenMatches("abc", "abc")).toBe(true);
    expect(tokenMatches("abd", "abc")).toBe(false);
    expect(tokenMatches("ab", "abc")).toBe(false);
    expect(tokenMatches(null, "abc")).toBe(false);
    expect(tokenMatches("", "")).toBe(false);
    expect(tokenMatches("abc", undefined)).toBe(false);
  });
  it("accepts only this app's origin (or none)", () => {
    expect(sameOrigin(undefined, "10.0.1.39:3400")).toBe(true);
    expect(sameOrigin("http://10.0.1.39:3400", "10.0.1.39:3400")).toBe(true);
    expect(sameOrigin("https://evil.example", "10.0.1.39:3400")).toBe(false);
    expect(sameOrigin("null", "10.0.1.39:3400")).toBe(false);
    expect(sameOrigin("http://10.0.1.39:3400", undefined)).toBe(false);
  });
});

describe("login rate limit", () => {
  it("blocks an address after 5 failures for 15 minutes, and everyone after 20", () => {
    let t = 0;
    const l = new LoginLimiter(() => t);
    for (let i = 0; i < 5; i++) {
      expect(l.blocked("1.1.1.1")).toBe(false);
      l.fail("1.1.1.1");
    }
    expect(l.blocked("1.1.1.1")).toBe(true);
    expect(l.blocked("2.2.2.2")).toBe(false);
    t += l.windowMs + 1;
    expect(l.blocked("1.1.1.1")).toBe(false);
    for (let i = 0; i < 20; i++) l.fail(`10.0.0.${i}`);
    expect(l.blocked("3.3.3.3")).toBe(true);
  });
  it("a success clears the address's count", () => {
    const l = new LoginLimiter();
    for (let i = 0; i < 4; i++) l.fail("1.1.1.1");
    l.succeed("1.1.1.1");
    l.fail("1.1.1.1");
    expect(l.blocked("1.1.1.1")).toBe(false);
  });
});

describe("cookies", () => {
  it("are __Host-, HttpOnly, SameSite=Strict and Secure by default", () => {
    const c = sessionCookie(true);
    expect(c.name).toBe("__Host-carmia_operator");
    expect(c.set("x")).toMatch(/^__Host-carmia_operator=x; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=\d+$/);
    expect(sessionCookie(false).set("x")).not.toContain("Secure");
    expect(c.clear()).toContain("Max-Age=0");
  });
  it("parse the first value of each name", () => {
    expect(parseCookies("a=1; b=x%20y; a=2")).toEqual({ a: "1", b: "x y" });
    expect(parseCookies(undefined)).toEqual({});
  });
});
