import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StudioClient, type Org } from "./api.ts";
import { createApp } from "./app.ts";
import { hashPassword } from "./auth.ts";

const PASSWORD = "operator test password";
const org: Org = { id: "o1", name: "Acme <script>alert(1)</script>", slug: "acme", status: "ACTIVE", suspendedAt: null, suspendedReason: null, createdAt: "2026-12-20T00:00:00Z", members: 1, courses: 0, owners: [{ id: "u1", name: "Ann", email: "ann@acme.test", setupPending: true, disabled: false }] };
const studioCalls: { url: string; body: unknown }[] = [];

let server: Server;
let base: string;

beforeAll(async () => {
  const client = new StudioClient({
    baseUrl: "http://studio.test",
    secret: "x".repeat(40),
    fetch: async (url, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      studioCalls.push({ url, body });
      if (init?.method === "POST" && url.endsWith("/orgs")) return Response.json({ org, owner: { id: "u1", name: "Ann", email: "ann@acme.test", existingAccount: false }, setupLink: "http://studio.test/reset/TOKEN", signInLink: "http://studio.test/login", emailed: false }, { status: 201 });
      if (url.endsWith("/orgs")) return Response.json({ orgs: [org] });
      return Response.json({ org });
    },
  });
  server = createServer(createApp({ passwordHash: await hashPassword(PASSWORD), secureCookie: false, client }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0]!;
const csrfOf = (html: string) => /name="csrf" value="([^"]+)"/.exec(html)?.[1] ?? "";
const post = (path: string, cookie: string, form: Record<string, string>, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: "POST", redirect: "manual", headers: { cookie, "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(form) });

async function signIn() {
  const page = await fetch(`${base}/login`);
  const pre = cookieOf(page);
  const r = await post("/login", pre, { csrf: csrfOf(await page.text()), password: PASSWORD });
  expect(r.status).toBe(303);
  const cookie = cookieOf(r);
  expect(cookie).not.toBe(pre);
  const home = await fetch(`${base}/`, { headers: { cookie } });
  return { cookie, csrf: csrfOf(await home.text()) };
}

describe("operator app", () => {
  it("sends people who aren't signed in to the sign-in page, with strict headers", async () => {
    const r = await fetch(`${base}/`, { redirect: "manual" });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/login");
    const page = await fetch(`${base}/login`);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    // Not no-referrer: that makes browsers send `Origin: null` on form posts, and every form would be refused.
    expect(page.headers.get("referrer-policy")).toBe("same-origin");
    expect(page.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
  });

  it("refuses a sign-in without the form's CSRF token, or with the wrong password", async () => {
    const page = await fetch(`${base}/login`);
    const pre = cookieOf(page);
    const noToken = await post("/login", pre, { password: PASSWORD });
    expect(noToken.status).toBe(303);
    expect(noToken.headers.get("set-cookie")).toBeNull();
    const wrong = await post("/login", pre, { csrf: csrfOf(await page.text()), password: "nope" });
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain("That password isn&#39;t right.");
  });

  it("needs the session's CSRF token and this app's origin for every change", async () => {
    const { cookie, csrf } = await signIn();
    const form = { name: "Acme", ownerEmail: "ann@acme.test" };
    const before = studioCalls.length;
    expect((await post("/orgs", cookie, form)).status).toBe(403);
    expect((await post("/orgs", cookie, { ...form, csrf: csrf.slice(0, -1) + (csrf.endsWith("A") ? "B" : "A") })).status).toBe(403);
    expect((await post("/orgs", cookie, { ...form, csrf }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("/orgs", "", { ...form, csrf })).status).toBe(403);
    expect(studioCalls.length).toBe(before);
    const ok = await post("/orgs", cookie, { ...form, csrf }, { origin: base });
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("/orgs/o1");
    expect(studioCalls.at(-1)!.body).toEqual({ name: "Acme", ownerEmail: "ann@acme.test" });
    // The setup link shows once, and names are escaped.
    const detail = await (await fetch(`${base}/orgs/o1`, { headers: { cookie } })).text();
    expect(detail).toContain("http://studio.test/reset/TOKEN");
    expect(detail).toContain("Acme &lt;script&gt;");
    expect(detail).not.toContain("<script>alert");
    expect(await (await fetch(`${base}/orgs/o1`, { headers: { cookie } })).text()).not.toContain("reset/TOKEN");
  });

  it("signing out ends the session", async () => {
    const { cookie, csrf } = await signIn();
    expect((await post("/logout", cookie, { csrf })).status).toBe(303);
    const r = await fetch(`${base}/`, { headers: { cookie }, redirect: "manual" });
    expect(r.headers.get("location")).toBe("/login");
  });

  it("locks sign-in after repeated failures", async () => {
    const page = await fetch(`${base}/login`);
    const pre = cookieOf(page);
    const csrf = csrfOf(await page.text());
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await post("/login", pre, { csrf, password: `wrong ${i}` })).status);
    expect(codes.slice(-1)[0]).toBe(429);
    // Even the right password is refused while locked.
    expect((await post("/login", pre, { csrf, password: PASSWORD })).status).toBe(429);
  });
});
