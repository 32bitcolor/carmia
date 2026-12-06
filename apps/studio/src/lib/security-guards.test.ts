import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { isPrivateAddress } = await import("./net");
const { safeNext } = await import("./safe-next");

describe("safeNext (post-sign-in redirect)", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/courses/abc?tab=1")).toBe("/courses/abc?tab=1");
    expect(safeNext("/oauth/authorize?client_id=x")).toBe("/oauth/authorize?client_id=x");
  });
  it("refuses anything a browser could read as another site", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\\/evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "evil.com", "", null, undefined, "/a\\b"]) expect(safeNext(bad)).toBe("/");
  });
});

describe("isPrivateAddress (SSRF guard)", () => {
  it("blocks private, loopback, link-local and special ranges", () => {
    for (const ip of ["10.0.1.65", "127.0.0.1", "0.0.0.0", "169.254.169.254", "172.16.0.1", "192.168.1.1", "100.64.0.1", "192.0.0.1", "198.18.0.1", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "::ffff:a00:141", "64:ff9b::a00:141", "2002:a00:1::1"])
      expect(isPrivateAddress(ip), ip).toBe(true);
  });
  it("allows public addresses", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "104.16.0.1", "2606:4700::1111", "2a00:1450:4001::200e", "::ffff:8.8.8.8"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
});
