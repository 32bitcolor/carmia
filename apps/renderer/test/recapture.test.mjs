// Server recapture: the renderer opens a screen with a saved session and captures it the way Carmia Capture does
// (the extension's serializer and page patches, from capture-page.js / capture-patches.js), against the mock portal's
// /console?files=1: an image, a cross-origin stylesheet with a background picture, a blob: picture the page revokes,
// and a closed shadow root. Then: an expired session is reported as signed out, and other sites are refused.
// Usage: node test/recapture.test.mjs (builds the bundles first; Playwright's Chromium installed).
import { spawn, execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { totp } from "../capture.mjs";

const R = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
execFileSync(process.execPath, ["build.mjs", "--server"], { cwd: `${R}/../capture-extension`, stdio: "ignore" });
let failed = 0;
const check = (ok, what) => (console.log(ok ? "✓" : "✗", what), ok || failed++);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PPORT = 33931, RPORT = 33932;
const procs = [];
const start = async (args, env, ready) => {
  const p = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  procs.push(p);
  let log = "";
  p.stdout.on("data", (d) => (log += d));
  p.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 80 && !ready(log); i++) await wait(100);
  return () => log;
};
await start([`${R}/test/mock-portal.mjs`, String(PPORT)], {}, () => true);
await wait(500);
const rlog = await start([`${R}/server.mjs`], { PORT: String(RPORT), INTERNAL_SECRET: "test-secret", CAPTURE_ALLOW_PRIVATE: "1" }, (l) => l.includes("listening"));
const call = async (path, body) => {
  const r = await fetch(`http://127.0.0.1:${RPORT}${path}`, { method: "POST", headers: { "x-internal-secret": "test-secret", "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${path} ${r.status}: ${text}`);
  return JSON.parse(text);
};
const portal = `http://localhost:${PPORT}`;

try {
  // A signed-in session, as a live sign-in would have saved it.
  const b = await chromium.launch();
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.goto(`${portal}/login`);
  await p.fill("input[name=email]", "admin@example.test");
  await p.click("button");
  await p.fill("input[name=password]", "demo-password");
  await p.click("button");
  await p.fill("input[name=otp]", totp("JBSWY3DPEHPK3PXP"));
  await p.click("button");
  await p.waitForURL(/\/app\//);
  const session = await ctx.storageState();
  await b.close();

  const r = await call("/recapture", { url: `${portal}/console?files=1#/users`, allowedHosts: ["localhost", "127.0.0.1"], session, viewport: { width: 1280, height: 800 } });
  check(r.signedIn === true, `signed in with the saved session (${r.url?.replace(portal, "")})`);
  check(/data-cf="\d+"/.test(r.html) && /<h1[^>]*>Users<\/h1>/.test(r.html), "captured the screen as cf-capture/1 (the Users page, every element numbered)");
  check(r.title === "Users | Demo Console" && r.viewport.width === 1280, `title and size kept (${r.title}, ${r.viewport.width}×${r.viewport.height})`);
  check(!/<script/i.test(r.html), "no scripts in the capture");
  check(/\.hero-note\{color:#0a7a3f/.test(r.html.replace(/\s/g, "")) || /hero-note/.test(r.html) && /0a7a3f/.test(r.html), "the cross-origin stylesheet is filled in");
  const byUrl = new Map(r.files.map((f) => [f.url, f]));
  check(byUrl.has(`${portal}/__files/logo.svg`) && byUrl.get(`${portal}/__files/logo.svg`).mime === "image/svg+xml", "the image's file came with it");
  check([...byUrl.keys()].some((u) => u.endsWith("/__files/bg.png")), "the stylesheet's background picture came with it");
  check([...byUrl.keys()].some((u) => u.startsWith("blob:")), "the revoked blob: picture came with it (page patch)");
  check(r.html.includes("Inside a closed shadow root"), "the closed shadow root is in the capture");
  check(r.missing === 0, `no files missing (${r.missing})`);
  check(r.session?.cookies?.some((c) => c.name === "demo_sid"), "the refreshed session comes back");

  const out = await call("/recapture", { url: `${portal}/console#/users`, allowedHosts: ["localhost"], session: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
  check(out.signedIn === false && !out.html, `an expired session is reported as signed out (${out.url?.replace(portal, "")})`);

  const other = await fetch(`http://127.0.0.1:${RPORT}/recapture`, { method: "POST", headers: { "x-internal-secret": "test-secret" }, body: JSON.stringify({ url: "https://example.org/", allowedHosts: ["localhost"], session, viewport: {} }) });
  check(other.status === 422 && /isn't one of/.test(await other.text()), "a screen on another site is refused");
} catch (e) {
  check(false, String(e?.message ?? e).slice(0, 400));
  console.log(rlog().slice(-1500));
} finally {
  for (const p of procs) p.kill();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nserver recapture (renderer) passed");
process.exit(failed ? 1 : 0);
