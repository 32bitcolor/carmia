import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let orgs = 1;
vi.mock("./db", () => ({ rootPrisma: { organization: { count: async () => orgs } } }));
const { connectionFetch } = await import("./connection-fetch");

const asked: string[] = [];
const server = createServer((req, res) => (asked.push(`${req.method} ${req.url}`), res.end("{}")));
let base = "";
beforeAll(() => new Promise<void>((r) => server.listen(0, "127.0.0.1", () => ((base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`), r()))));
afterAll(() => void server.close());
beforeEach(() => {
  asked.length = 0;
  delete process.env.ALLOW_PRIVATE_CONNECTIONS;
  delete (globalThis as { __cfManyOrgs?: unknown }).__cfManyOrgs;
});

describe("connectionFetch", () => {
  it("reaches a private address on a server for one organization", async () => {
    orgs = 1;
    expect((await connectionFetch(`${base}/token`, { method: "POST", body: new URLSearchParams({ a: "1" }) })).status).toBe(200);
    expect(asked).toEqual(["POST /token"]);
  });
  it("never does where there are several, by address or by a name that leads there", async () => {
    orgs = 2;
    for (const url of [`${base}/token`, "http://localhost/", "http://169.254.169.254/latest/meta-data/", "http://127.0.0.1.nip.io/"]) await expect(connectionFetch(url, { method: "POST", body: "x" }), url).rejects.toThrow();
    expect(asked).toEqual([]);
  });
  it("does when the operator allows it", async () => {
    orgs = 2;
    process.env.ALLOW_PRIVATE_CONNECTIONS = "1";
    expect((await connectionFetch(base)).status).toBe(200);
  });
});
