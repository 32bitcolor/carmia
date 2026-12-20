import { describe, expect, it } from "vitest";
import { searchOrgs, StudioClient, StudioError, type Org } from "./api.ts";

const SECRET = "s".repeat(40);
type Call = { url: string; init: RequestInit };

function fake(status: number, body: unknown, calls: Call[] = []) {
  return {
    calls,
    fetch: async (url: string, init?: RequestInit) => {
      calls.push({ url, init: init ?? {} });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    },
  };
}

const org: Org = { id: "o1", name: "Acme", slug: "acme", status: "ACTIVE", suspendedAt: null, suspendedReason: null, createdAt: "2026-12-20T00:00:00Z", members: 2, courses: 3, owners: [{ id: "u1", name: "Ann", email: "ann@acme.test", setupPending: true, disabled: false }] };

describe("StudioClient", () => {
  it("sends the secret as a bearer token to the internal API, and JSON bodies", async () => {
    const f = fake(200, { org });
    const c = new StudioClient({ baseUrl: "http://studio:3000/", secret: SECRET, fetch: f.fetch });
    await c.suspend("o1", "unpaid");
    const call = f.calls[0]!;
    expect(call.url).toBe("http://studio:3000/api/internal/orgs/o1");
    expect(call.init.method).toBe("POST");
    expect((call.init.headers as Record<string, string>).authorization).toBe(`Bearer ${SECRET}`);
    expect(JSON.parse(String(call.init.body))).toEqual({ action: "suspend", reason: "unpaid" });
    expect(call.init.redirect).toBe("error");
  });
  it("escapes ids in the path", async () => {
    const f = fake(200, { org });
    await new StudioClient({ baseUrl: "http://studio:3000", secret: SECRET, fetch: f.fetch }).get("../x?y");
    expect(f.calls[0]!.url).toBe("http://studio:3000/api/internal/orgs/..%2Fx%3Fy");
  });
  it("passes the studio's messages through", async () => {
    const c = new StudioClient({ baseUrl: "http://studio:3000", secret: SECRET, fetch: fake(409, { error: "That name is taken. Choose another." }).fetch });
    await expect(c.create({ name: "Acme", ownerEmail: "a@b.co" })).rejects.toMatchObject({ message: "That name is taken. Choose another.", status: 409 });
  });
  it("explains a wrong secret and an unreachable studio", async () => {
    const wrong = new StudioClient({ baseUrl: "http://studio:3000", secret: SECRET, fetch: fake(404, { error: "Not found." }).fetch });
    await expect(wrong.list()).rejects.toThrow(/INTERNAL_SECRET/);
    const missing = new StudioClient({ baseUrl: "http://studio:3000", secret: SECRET, fetch: fake(404, { error: "No such organization." }).fetch });
    await expect(missing.get("x")).rejects.toMatchObject({ message: "No such organization.", status: 404 });
    const down = new StudioClient({ baseUrl: "http://studio:3000", secret: SECRET, fetch: async () => Promise.reject(new Error("ECONNREFUSED")) });
    const e = await down.list().catch((x) => x);
    expect(e).toBeInstanceOf(StudioError);
    expect(e.message).toMatch(/Couldn't reach Carmia/);
  });
  it("refuses a short secret or a non-http URL", () => {
    expect(() => new StudioClient({ baseUrl: "http://studio:3000", secret: "short" })).toThrow(/32 characters/);
    expect(() => new StudioClient({ baseUrl: "file:///etc", secret: SECRET })).toThrow(/http/);
  });
});

describe("searchOrgs", () => {
  it("finds by name, sign-in name or owner", () => {
    const b: Org = { ...org, id: "o2", name: "Beta Co", slug: "beta", owners: [] };
    expect(searchOrgs([org, b], "")).toHaveLength(2);
    expect(searchOrgs([org, b], "ACME").map((o) => o.id)).toEqual(["o1"]);
    expect(searchOrgs([org, b], "beta").map((o) => o.id)).toEqual(["o2"]);
    expect(searchOrgs([org, b], "ann@").map((o) => o.id)).toEqual(["o1"]);
    expect(searchOrgs([org, b], "zzz")).toEqual([]);
  });
});
