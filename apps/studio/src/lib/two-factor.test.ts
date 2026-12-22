import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SESSION_SECRET ??= "test-session-secret-0123456789abcdef";
const { cleanCode, codeAt, fromBase32, matchStep, newTotpSecret, otpauthUri, stepAt, toBase32 } = await import("./totp");
const { cleanRecoveryCode, newRecoveryCode, recoveryHash } = await import("./recovery-codes");
const { sealer } = await import("./seal");
const { passkeyHost } = await import("./passkey-host");

// RFC 6238 appendix B, SHA-1, last six digits.
const RFC = toBase32(Buffer.from("12345678901234567890"));

describe("authenticator codes", () => {
  it("matches the RFC 6238 test vectors", () => {
    for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]] as const) expect(codeAt(RFC, stepAt(t * 1000))).toBe(code);
  });
  it("base32 round-trips every length", () => {
    for (let n = 1; n < 24; n++) {
      const b = Buffer.from(Array.from({ length: n }, (_, i) => (i * 37 + n) & 255));
      expect(fromBase32(toBase32(b))).toEqual(b);
    }
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });
  it("allows one step of clock drift, and no more", () => {
    const now = 1_800_000_015_000;
    const s = stepAt(now);
    for (const [d, ok] of [[-2, false], [-1, true], [0, true], [1, true], [2, false]] as const) expect(matchStep(RFC, codeAt(RFC, s + d), 0, now) !== null, `${d}`).toBe(ok);
  });
  it("never accepts a step again, or an earlier one", () => {
    const now = 1_800_000_015_000;
    const s = stepAt(now);
    expect(matchStep(RFC, codeAt(RFC, s), s, now)).toBeNull();
    expect(matchStep(RFC, codeAt(RFC, s - 1), s, now)).toBeNull();
    expect(matchStep(RFC, codeAt(RFC, s + 1), s, now)).toBe(s + 1);
  });
  it("reads codes as people paste them", () => {
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    for (const bad of ["12345", "1234567", "12345a", "", "١٢٣٤٥٦"]) expect(cleanCode(bad)).toBeNull();
  });
  it("names the account in the app, whatever the organization is called", () => {
    const u = new URL(otpauthUri(RFC, "ada+x@acme.test", "Acme: Training & Co"));
    expect(u.searchParams.get("issuer")).toBe("Acme  Training & Co");
    expect(u.searchParams.get("secret")).toBe(RFC);
    expect(decodeURIComponent(u.pathname)).toContain("ada+x@acme.test");
  });
});

describe("recovery codes", () => {
  it("are long, different, and read back however they're typed", () => {
    const codes = Array.from({ length: 50 }, newRecoveryCode);
    expect(new Set(codes).size).toBe(50);
    for (const c of codes) {
      expect(c).toMatch(/^[a-z2-7]{4}(-[a-z2-7]{4}){3}$/);
      const h = recoveryHash(cleanRecoveryCode(c)!);
      for (const typed of [c.toUpperCase(), c.replace(/-/g, ""), ` ${c.replace(/-/g, " ")} `, c.replace(/o/g, "0").replace(/i/g, "1").replace(/b/g, "8")]) expect(recoveryHash(cleanRecoveryCode(typed)!)).toBe(h);
    }
    expect(cleanRecoveryCode("123456")).toBeNull();
  });
});

describe("sealed secrets", () => {
  it("open only for their own purpose, untouched, with the same SESSION_SECRET", () => {
    const a = sealer("two-factor");
    const s = a.seal({ x: 1 });
    expect(a.open(s)).toEqual({ x: 1 });
    expect(sealer("capture-credentials").open(s)).toBeNull();
    const bent = Uint8Array.from(s);
    bent[bent.length - 1]! ^= 1;
    expect(a.open(bent)).toBeNull();
    const before = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "another-session-secret-0123456789abc";
    expect(a.open(s)).toBeNull();
    process.env.SESSION_SECRET = before;
  });
});

describe("where passkeys work", () => {
  it("only on HTTPS (or this computer), under a name", () => {
    for (const [url, host] of [["https://learn.acme.com", "learn.acme.com"], ["https://learn.acme.com:8443", "learn.acme.com"], ["http://localhost:3100", "localhost"], ["http://learn.acme.com", null], ["https://10.0.1.5", null], ["http://127.0.0.1:3000", null], ["https://[fd00::1]", null]] as const) expect(passkeyHost(url), url).toBe(host);
  });
});
