// Live sign-in for server recapture, end to end against the mock portal's strict sign-in (email, then password,
// then a six-box authenticator code; no form, Continue enabled only after typing): everything goes through the
// streamed frames and forwarded input, as a person in Carmia would do it. Then the kept session is checked: it
// holds only the portal's cookies, it's signed in, and an empty session isn't.
// Usage: node test/live.test.mjs (with Playwright's Chromium installed).
import { execFileSync, spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { appHosts, autoLogin, hostMatches, totp } from "../capture.mjs";
import { keepHosts } from "../live.mjs";

const R = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
let failed = 0;
const check = (ok, what) => (console.log(ok ? "✓" : "✗", what), ok || failed++);
{
  // "jumpcloud.com" means its subdomains too; the start page's host always counts; look-alikes don't.
  const h = appHosts("https://console.jumpcloud.com/login/admin", ["jumpcloud.com"]);
  check(hostMatches("console.jumpcloud.com", h) && hostMatches("jumpcloud.com", h) && !hostMatches("jumpcloud.com.evil.example", h) && !hostMatches("notjumpcloud.com", h), "a bare domain covers its subdomains, not look-alikes");
  const kept = keepHosts({ cookies: [{ name: "a", domain: "console.jumpcloud.com" }, { name: "b", domain: ".jumpcloud.com" }, { name: "c", domain: "evil.example" }], origins: [{ origin: "https://console.jumpcloud.com", localStorage: [] }] }, h);
  check(kept.cookies.map((c) => c.name).join() === "a,b" && kept.origins.length === 1, "the console's own cookies and storage are kept");
}
// Capturing from the view needs the capture scripts (generated, so not in the repository).
execFileSync(process.execPath, ["build.mjs", "--server"], { cwd: `${R}/../capture-extension`, stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// keepHosts: only the connection's hosts (and parent-domain cookies they receive).
const kept = keepHosts(
  {
    cookies: [{ domain: "console.example.com", name: "a" }, { domain: ".example.com", name: "b" }, { domain: "idp.other.com", name: "c" }, { domain: ".google.com", name: "d" }],
    origins: [{ origin: "https://console.example.com", localStorage: [] }, { origin: "https://idp.other.com", localStorage: [] }],
  },
  ["console.example.com"],
);
check(kept.cookies.map((c) => c.name).join() === "a,b" && kept.origins.length === 1, "keeps only the app's cookies and storage");

const PPORT = 33921, RPORT = 33922;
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
const viewport = { width: 1280, height: 800 };
let seq = 0;
const frame = async (until, tries = 20) => {
  for (let i = 0; i < tries; i++) {
    const f = await call("/live/frame", { id: "t1", after: seq, wait: 2000 });
    if (f.seq) seq = f.seq;
    if (!until || until(f)) return f;
  }
  throw new Error("no matching frame");
};

try {
  // Where the email box and Continue sit (measured in a separate browser: the layout is fixed).
  const b = await chromium.launch();
  const m = await (await b.newContext({ viewport })).newPage();
  await m.goto(`${portal}/login/strict`);
  const box = (sel) => m.locator(sel).boundingBox().then((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
  const email = await box("#v");
  const go = await box("#go");
  await b.close();

  check((await fetch(`http://127.0.0.1:${RPORT}/live/start`, { method: "POST", body: "{}" })).status === 403, "live endpoints need the internal secret");
  await call("/live/start", { id: "t1", startUrl: `${portal}/console`, allowedHosts: ["localhost"], viewport });
  const f0 = await frame((f) => f.image && /\/login\/strict/.test(f.url));
  check(Buffer.from(f0.image, "base64").subarray(0, 2).toString("hex") === "ffd8", `streams the sign-in page as JPEG frames (${f0.url.replace(portal, "")})`);

  // Email: by mouse, then typing; Continue by mouse.
  const key = (k) => [{ t: "keydown", key: k }, { t: "keyup", key: k }];
  const type = (s) => [...s].flatMap(key);
  await call("/live/input", { id: "t1", events: [{ t: "down", ...email }, { t: "up", ...email }, ...type("admin@example.test")] });
  await wait(300);
  await call("/live/input", { id: "t1", events: [{ t: "down", ...go }, { t: "up", ...go }] });
  await wait(1500);
  // Password: keyboard only (Tab to the box, type, Tab to Continue, Enter).
  await call("/live/input", { id: "t1", events: [...key("Tab"), ...type("demo-password"), ...key("Tab"), ...key("Enter")] });
  await wait(1500);
  // Authenticator code: six boxes, focus moves on by itself; pasted text works too (the first box).
  const code = totp("JBSWY3DPEHPK3PXP");
  await call("/live/input", { id: "t1", events: [...key("Tab"), { t: "text", text: code[0] }, ...type(code.slice(1)), ...key("Tab"), ...key("Enter")] });
  const done = await frame((f) => /\/console/.test(f.url), 30);
  check(/\/console/.test(done.url), `signed in through the live view (${done.url.replace(portal, "")})`);

  const early = await call("/live/start", { id: "t2", startUrl: `${portal}/console`, allowedHosts: ["localhost"], viewport }).then(() => call("/live/finish", { id: "t2" }));
  check(early.signedIn === false && early.session === null, "finishing on a sign-in page keeps the view open and saves nothing");
  await call("/live/close", { id: "t2" });
  const fin = await call("/live/finish", { id: "t1" });
  check(fin.signedIn === true, "finish reports signed in");
  check(fin.session.cookies.some((c) => c.name === "demo_sid") && fin.session.cookies.every((c) => c.domain === "localhost"), "keeps the portal's session cookie, nothing else");
  check(!JSON.stringify(fin).includes("demo-password"), "nothing typed is in the session");
  const gone = await fetch(`http://127.0.0.1:${RPORT}/live/frame`, { method: "POST", headers: { "x-internal-secret": "test-secret" }, body: JSON.stringify({ id: "t1" }) });
  check(gone.status === 404, "the live session is closed after finishing");

  const ok = await call("/session/check", { startUrl: `${portal}/console`, allowedHosts: ["localhost"], session: fin.session, viewport });
  check(ok.signedIn === true && ok.session?.cookies?.length > 0, `the saved session is signed in (${ok.url.replace(portal, "")})`);
  const out = await call("/session/check", { startUrl: `${portal}/console`, allowedHosts: ["localhost"], session: { cookies: [], origins: [] }, viewport });
  check(out.signedIn === false && out.session === null, `an empty session is signed out (${out.url.replace(portal, "")})`);
  // Saved sign-in: a signed-out check signs in by itself (email, password, authenticator code)…
  const creds = { username: "admin@example.test", password: "demo-password", totp: "JBSWY3DPEHPK3PXP" };
  const auto = await call("/session/check", { startUrl: `${portal}/console`, allowedHosts: ["localhost"], session: { cookies: [], origins: [] }, credentials: creds, viewport });
  check(auto.signedIn && auto.autoSignedIn && auto.session?.cookies?.length > 0, `a signed-out check signs in by itself with a saved sign-in (${auto.signInNote || "ok"})`);
  const wrong = await call("/session/check", { startUrl: `${portal}/console`, allowedHosts: ["localhost"], session: { cookies: [], origins: [] }, credentials: { ...creds, password: "nope" }, viewport });
  check(!wrong.signedIn && /password/.test(wrong.signInNote), `a wrong saved password says what happened (${wrong.signInNote})`);
  // Never "signed in" without seeing the app; an app's own SSO settings page isn't a sign-in page.
  for (const [path, want, what] of [["/login/slow", false, "a sign-in page that draws its form late is signed out"], ["/login/blank", false, "a blank sign-in page is signed out"], ["/console/sso", true, "an app page about single sign-on is signed in"]])
    check((await call("/session/check", { startUrl: portal + path, allowedHosts: ["localhost"], session: { cookies: [], origins: [] }, viewport })).signedIn === want, what);

  // The live view opens signed in: with the saved session, or by signing in with the saved sign-in first.
  const open = async (id, extra) => {
    const r = await call("/live/start", { id, startUrl: `${portal}/console`, allowedHosts: ["localhost"], viewport, ...extra });
    const f = await call("/live/frame", { id, after: 0, wait: 5000 });
    await call("/live/close", { id });
    return { ...r, url: f.url };
  };
  const bySession = await open("t3", { session: fin.session });
  check(bySession.signedIn && !bySession.autoSignedIn && /\/console/.test(bySession.url), "the live view opens signed in with the saved session");
  const byCreds = await open("t4", { session: { cookies: [], origins: [] }, credentials: creds });
  check(byCreds.signedIn && byCreds.autoSignedIn && /\/console/.test(byCreds.url) && byCreds.session.cookies.length > 0, `…or signs in with the saved sign-in first (${byCreds.signInNote || "ok"})`);
  check(!JSON.stringify(byCreds).includes(creds.password) && !JSON.stringify(byCreds).includes(creds.totp), "the sign-in's values never come back");
  // Capture from the view: what's on show, an opened menu included; never a sign-in page.
  await call("/live/start", { id: "t6", startUrl: `${portal}/console`, allowedHosts: ["localhost"], viewport, session: fin.session });
  const b3 = await chromium.launch();
  const c3 = await b3.newContext({ viewport, storageState: fin.session });
  const p3 = await c3.newPage();
  await p3.goto(`${portal}/console`);
  const dm = await p3.locator("#dm").boundingBox();
  await b3.close();
  const menuOpen = (html) => /id="dm-menu"(?![^>]*hidden)/.test(html);
  const closed = await call("/live/capture", { id: "t6" });
  const at = { x: dm.x + dm.width / 2, y: dm.y + dm.height / 2 };
  await call("/live/input", { id: "t6", events: [{ t: "down", ...at }, { t: "up", ...at }] });
  const opened = await call("/live/capture", { id: "t6" });
  check(closed.signedIn && closed.html.includes("data-cf=") && !menuOpen(closed.html) && menuOpen(opened.html), "captures what the live view shows, an open menu included, and more than once");
  check(!/<script/i.test(opened.html) && !("session" in opened), "…without scripts or the session");
  await call("/live/close", { id: "t6" });
  await call("/live/start", { id: "t7", startUrl: `${portal}/console`, allowedHosts: ["localhost"], viewport });
  check((await call("/live/capture", { id: "t7" })).signedIn === false, "a sign-in page isn't captured");
  await call("/live/close", { id: "t7" });
  // It didn't work: a clean sign-in page, with nothing of the attempt left in it.
  await call("/live/start", { id: "t5", startUrl: `${portal}/console`, allowedHosts: ["localhost"], viewport, credentials: { ...creds, password: "wrong-one" } }).then((r) => check(!r.signedIn && r.session === null && /password/.test(r.signInNote), "a failed saved sign-in opens the sign-in page and says why"));
  const f5 = await call("/live/frame", { id: "t5", after: 0, wait: 5000 });
  check(/\/login\/strict/.test(f5.url) && (await call("/live/finish", { id: "t5", force: true })).session.cookies.length === 0, "…starting clean, without the attempt's session");

  // …but never types into a sign-in page on another site (127.0.0.1 isn't one of this app's sites).
  const b2 = await chromium.launch();
  const other = await (await b2.newContext({ viewport })).newPage();
  await other.goto(`http://127.0.0.1:${PPORT}/login`);
  const did = await autoLogin(other, creds, ["localhost"]);
  check(/not one of the app's sites/.test(did.join()) && (await other.locator("input[type=email]").inputValue()) === "", `a sign-in page off the app's sites gets nothing typed (${did.join()})`);
  await b2.close();
} catch (e) {
  check(false, String(e?.message ?? e));
  console.log(rlog().slice(-1500));
} finally {
  for (const p of procs) p.kill();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nlive sign-in passed");
process.exit(failed ? 1 : 0);
