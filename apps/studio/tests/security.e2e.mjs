// Security regressions (the December hardening pass): framing headers, post-sign-in redirects, script in
// course/lesson descriptions, server-side fetches to private addresses, and the OAuth consent screen.
// Needs studio :3100 + collab :3200 and a built player, or a hosted studio (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD;
// the per-network sign-in cap is only exercised locally). Usage: node tests/security.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { createHash, randomBytes } from "node:crypto";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base);
const stamp = Date.now().toString(36);
let failed = 0;
const check = (ok, what) => {
  console.log(ok ? "✓" : "✗", what);
  if (!ok) failed++;
};

/* ------------------------------------------------------------- headers */
const head = async (path) => (await fetch(base + path, { redirect: "manual" })).headers;
let h = await head("/login");
check(h.get("x-frame-options") === "SAMEORIGIN" && /frame-ancestors 'self'/.test(h.get("content-security-policy") ?? ""), "pages can't be framed by other sites");
check(h.get("x-content-type-options") === "nosniff" && h.get("referrer-policy") === "strict-origin-when-cross-origin", "pages send nosniff and a referrer policy");
h = await head("/storyline/000000000000000000000000/story.html");
check(!h.get("x-frame-options"), "Storyline publishes stay frameable (live packages frame them from an LMS)");
h = await head("/assets/000000000000000000000000.webp");
check(!h.get("x-frame-options"), "assets stay frameable");

/* -------------------------------------------------- sign-in and redirects */
const b = await browserType.launch();
const page = await (await b.newContext()).newPage();
for (const next of ["/\\evil.example", "//evil.example", "/\t/evil.example"]) {
  await page.context().clearCookies();
  await page.goto(`${base}/login?next=${encodeURIComponent(next)}`);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => u.pathname !== "/login", { timeout: 15_000 }).catch(() => {}); // the network is also idle before the form is sent
  await page.waitForLoadState("networkidle");
  check(new URL(page.url()).origin === new URL(base).origin && new URL(page.url()).pathname === "/", `sign-in with next=${JSON.stringify(next)} stays on Carmia (${page.url()})`);
}

// One network trying many accounts is stopped (per-IP cap), without touching anyone else's sign-in.
// Only locally: a hosted studio rightly ignores the spoofed X-Forwarded-For, so the cap would land on this
// machine's real address and lock every test run on the shared network out of signing in for 15 minutes.
if (!local) console.log("- per-network sign-in cap skipped: on a hosted studio it would lock out this machine's real network");
else {
  const sprayer = await (await b.newContext({ extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 20}` } })).newPage();
  let last = "";
  for (let i = 0; i < 31; i++) {
    await sprayer.goto(`${base}/login`);
    await sprayer.fill("#email", `spray${i}-${Date.now()}@example.com`);
    await sprayer.fill("#password", "Winter2026!");
    await sprayer.click("button:has-text('Sign in')");
    await sprayer.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
    last = (await sprayer.getByRole("alert").filter({ hasText: /\S/ }).first().textContent()) ?? "";
  }
  check(/from your network/.test(last), `the 31st failed sign-in from one IP is refused (${last.trim().slice(0, 70)})`);
  await sprayer.goto(`${base}/login`);
  await sprayer.fill("#email", email);
  await sprayer.fill("#password", password);
  await sprayer.click("button:has-text('Sign in')");
  await sprayer.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
  check(/from your network/.test((await sprayer.getByRole("alert").filter({ hasText: /\S/ }).first().textContent()) ?? ""), "…even with a correct password, until the window passes");
  check(new URL(page.url()).pathname !== "/login", "other networks still sign in");
  await sprayer.context().close();
}

/* ------------------------------------------------------------------ MCP */
await page.goto(base + "/settings/connections");
const TOKEN_NAME = `Security e2e ${stamp}`;
await page.fill("#t-name", TOKEN_NAME);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "security-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const raw = (name, args = {}) => mcp.callTool({ name, arguments: args });
const call = async (name, args = {}) => {
  const r = await raw(name, args);
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

// Script in descriptions (rich text from editors, agents, imports and translations) never runs in the player.
const TITLE = `Security e2e ${stamp}`;
const course = await call("create_course", { title: TITLE, lessons: [{ title: "One", blocks: [{ type: "text", content: { body: "<p>Body</p>" } }] }] });
try {
  const full = await call("get_course", { course_id: course.id, detail: "full" });
  await call("update_course", { course_id: course.id, description: `<p>Cover</p><img src=x onerror="window.__pwned='cover'">` });
  await call("update_lesson", { course_id: course.id, lesson_id: full.lessons[0].id, description: `<p>Lead</p><img src=x onerror="window.__pwned='lesson'">` });
  const link = await call("create_review_link", { course_id: course.id });
  const reviewer = await (await b.newContext()).newPage();
  await reviewer.goto(link.url.replace(/^https?:\/\/[^/]+/, base));
  const frame = async () => {
    await reviewer.waitForTimeout(1500);
    const f = reviewer.frames().find((x) => x.url().includes("/demo/")) ?? reviewer.mainFrame();
    return f;
  };
  let f = await frame();
  const nameField = reviewer.getByLabel(/name/i).first();
  if (await nameField.isVisible().catch(() => false)) {
    await nameField.fill("Rev");
    await reviewer.getByRole("button", { name: /continue|start|review/i }).first().click().catch(() => {});
    f = await frame();
  }
  await f.locator(".cf-cover__desc").first().waitFor({ timeout: 20_000 });
  check((await f.locator(".cf-cover__desc img").count()) === 0 && (await f.locator(".cf-cover__desc").first().textContent())?.includes("Cover"), "course description: text kept, <img onerror> removed");
  await f.getByRole("button", { name: /start|begin/i }).first().click().catch(() => {});
  await f.locator(".cf-lesson-header__lead").first().waitFor({ timeout: 20_000 }).catch(() => {});
  check((await f.locator(".cf-lesson-header__lead img").count()) === 0, "lesson description: <img onerror> removed");
  check((await f.evaluate(() => window.__pwned ?? null)) === null && (await reviewer.evaluate(() => window.__pwned ?? null)) === null, "no script from a description ran");

  // Server-side fetches never reach private addresses (hostnames that resolve privately, not just IP literals).
  for (const url of ["https://10.0.1.65.nip.io/x.png", "https://127.0.0.1.nip.io/x.png", "https://localtest.me/x.png", "http://10.0.1.65:8006/x.png"]) {
    const r = await raw("upload_image_from_url", { url });
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    check(r.isError && /public|https/i.test(text), `upload_image_from_url refuses ${url} (${text.slice(0, 80)})`);
  }

  /* ---------------------------------------------------------- OAuth consent */
  const reg = await (await fetch(base + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: ["https://evil.example/callback"] }) })).json();
  const challenge = createHash("sha256").update(randomBytes(32).toString("base64url")).digest("base64url");
  await page.goto(`${base}/oauth/authorize?response_type=code&client_id=${reg.client_id}&redirect_uri=${encodeURIComponent("https://evil.example/callback")}&code_challenge=${challenge}&code_challenge_method=S256&state=x`);
  check(await page.getByText("evil.example", { exact: true }).isVisible(), "the consent screen names where approval sends you (not just the app's self-chosen name)");
  const bad = await (await fetch(base + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "x", redirect_uris: ["vbscript:msgbox(1)"] }) })).json();
  check(bad.error === "invalid_redirect_uri", "OAuth registration refuses script-scheme redirect URIs");

} finally {
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  // Revoke the token this run made.
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN_NAME}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch((e) => console.log("cleanup:", e.message));
  await page.waitForTimeout(500);
  await b.close();
}
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
