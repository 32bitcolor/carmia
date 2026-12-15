// Hosted sign-up end to end: someone asks for their own CourseForge at /signup → they get an email and a status
// page → an owner approves it in Admin → Hosted CourseForges → the host agent picks the job up over the internal
// API and reports PROVISIONING then READY → the requester is emailed a one-time owner-setup link, also shown on
// the status page. Plus: decline (with a reason), honeypot, reserved and taken addresses, rate limit, agent auth,
// remove (typed confirmation) and capacity.
// Needs tests/mock-notify.mjs and the studio started with TENANT_SIGNUP=1 TENANT_DOMAIN=lanternbay.net TENANT_MAX=3
//   TENANT_AGENT_SECRET=local-agent-secret-0123456789abcdefghijklmnop SMTP_URL=smtp://127.0.0.1:4625 MAIL_FROM=…
// Usage: node tests/tenant-signup.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import pg from "pg";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const MOCK = "http://127.0.0.1:4626";
const SECRET = process.env.TENANT_AGENT_SECRET ?? "local-agent-secret-0123456789abcdefghijklmnop";
const out = process.argv[2] ?? ".";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
await db.connect();
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const axe = async (page, label) => {
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  check(v.length === 0, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; ")})` : ""}`);
};
const mails = async () => (await (await fetch(`${MOCK}/__received`)).json()).mail;
const decodeQp = (raw) => raw.replace(/=\r?\n/g, "").replace(/(?:=[0-9A-F]{2})+/g, (run) => Buffer.from(run.split("=").slice(1).map((h) => parseInt(h, 16))).toString("utf8"));
const waitFor = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 500)); } return null; };
const agent = (method, path, body, secret = SECRET) => fetch(base + path, { method, headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });

// A clean slate: earlier runs' requests (and the rate-limit window they count toward).
await db.query(`DELETE FROM "TenantRequest" WHERE email LIKE '%@example.test'`);
await fetch(`${MOCK}/__reset`, { method: "POST" });
const stamp = Date.now().toString(36).slice(-5);
const slug = `fernwood-${stamp}`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const pub = await ctx.newPage();
await pub.emulateMedia({ reducedMotion: "reduce" });

/* ---- the login page links to sign-up (not while connecting an app) */
await pub.goto(base + "/login");
await pub.getByRole("link", { name: "Sign up" }).click();
await pub.waitForURL(base + "/signup");
check(true, "the login page links to sign-up");
await pub.goto(base + "/login?next=" + encodeURIComponent("/oauth/authorize?client_id=x"));
check((await pub.getByRole("link", { name: "Sign up" }).count()) === 0, "…but not while signing in to connect an app");
await pub.goto(base + "/login");
await axe(pub, "login page");

/* ---- the public page */
await pub.goto(base + "/signup");
check(await pub.getByRole("heading", { name: "Get your own CourseForge" }).isVisible(), "/signup is public");
await pub.fill("#orgName", "Fernwood Learning");
await pub.waitForFunction(() => document.querySelector("#slug")?.value === "fernwood-learning");
check(true, "the address is suggested from the organisation name");
await pub.fill("#slug", "admin");
check(!!(await waitFor(async () => (await pub.locator("#slug-help").textContent())?.includes("reserved"), 5000)), "a reserved address is flagged as you type");
await pub.fill("#slug", slug);
check(!!(await waitFor(async () => (await pub.locator("#slug-help").textContent())?.includes(`${slug}.lanternbay.net`), 5000)), "a free address shows where it'll be");
await pub.fill("#name", "Rowan Hale");
await pub.fill("#email", `rowan-${stamp}@example.test`);
await pub.fill("#note", "Onboarding courses for our volunteer rangers.");
await pub.fill("#password", "ranger-trail-2026");
await pub.fill("#confirm", "ranger-trail-2027");
check(await pub.getByText("The passwords don't match.").isVisible(), "a mismatched confirmation is flagged as you type");
await pub.click("button:has-text('Request my CourseForge')");
check(pub.url().endsWith("/signup") && (await pub.locator("#confirm").evaluate((el) => !el.checkValidity())), "…and the form won't submit");
await pub.fill("#confirm", "ranger-trail-2026");
check(!(await pub.getByText("The passwords don't match.").isVisible()), "matching passwords clear the warning");
await axe(pub, "sign-up page");
await pub.screenshot({ path: `${out}/signup.png` });
await pub.click("button:has-text('Request my CourseForge')");
await pub.waitForURL(/\/signup\/status\/[A-Za-z0-9_-]+\?new=1/);
const statusPath = new URL(pub.url()).pathname;
check(await pub.getByText("Thanks, Rowan").isVisible(), "the status page thanks them");
check((await pub.locator('[aria-current="step"]').textContent())?.includes("Approved"), "status: waiting for approval");
await axe(pub, "status page (pending)");
const row = (await db.query(`SELECT * FROM "TenantRequest" WHERE slug=$1`, [slug])).rows[0];
check(row?.status === "PENDING" && row.orgName === "Fernwood Learning", "the request is stored as PENDING");
check(/^scrypt\$/.test(row?.passwordHash ?? "") && !row.passwordHash.includes("ranger-trail"), "only a hash of the password is stored");
const ack = await waitFor(async () => (await mails()).find((m) => m.to.includes(`rowan-${stamp}@example.test`)));
check(ack && decodeQp(ack.raw).includes(statusPath), "the requester is emailed a link to their status page");
const ownerNote = await waitFor(async () => (await mails()).find((m) => decodeQp(m.raw).includes("asked for a CourseForge")));
check(!!ownerNote, "owners are told about the request");

/* ---- taken address, honeypot, rate limit */
await pub.goto(base + "/signup");
await pub.fill("#orgName", "Someone Else");
await pub.fill("#slug", slug);
check(!!(await waitFor(async () => (await pub.locator("#slug-help").textContent())?.includes("taken"), 5000)), "a requested address shows as taken");
await pub.fill("#slug", `bot-${stamp}`);
await pub.fill("#name", "Bot");
await pub.fill("#email", `bot-${stamp}@example.test`);
await pub.fill("#password", "bot-password-123"); await pub.fill("#confirm", "bot-password-123");
await pub.evaluate(() => { document.querySelector("#website").value = "http://spam.example"; });
await pub.click("button:has-text('Request my CourseForge')");
await pub.waitForURL(/\/signup\/status\//);
check((await db.query(`SELECT count(*)::int n FROM "TenantRequest" WHERE slug=$1`, [`bot-${stamp}`])).rows[0].n === 0, "the honeypot field drops bot sign-ups quietly");
check((await pub.goto(pub.url())).status() === 404, "…and their 'status page' is a 404");
for (let i = 0; i < 4; i++) {
  await pub.goto(base + "/signup");
  await pub.fill("#orgName", `Spam ${i}`);
  await pub.fill("#slug", `spam-${stamp}-${i}`);
  await pub.fill("#name", "Spam");
  await pub.fill("#email", `spam-${stamp}@example.test`);
  await pub.fill("#password", "spam-password-1"); await pub.fill("#confirm", "spam-password-1");
  await pub.click("button:has-text('Request my CourseForge')");
  await pub.waitForLoadState("networkidle");
}
check(await pub.getByRole("alert").filter({ hasText: "Too many requests" }).isVisible(), "a fourth request from one email in a day is refused");

/* ---- the agent API is closed without the secret */
check((await agent("GET", "/api/internal/tenants", undefined, "wrong-secret-wrong-secret-wrong-secret-1234")).status === 404, "the agent API 404s with a wrong secret");
check((await fetch(base + "/api/internal/tenants")).status === 404, "…and with none");
check(((await (await agent("GET", "/api/internal/tenants")).json()).work ?? []).every((w) => w.slug !== slug), "a pending request isn't handed to the agent");

/* ---- an owner approves */
const team = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
await team.emulateMedia({ reducedMotion: "reduce" });
await team.goto(base + "/login"); await team.fill("#email", "owner@courseforge.local"); await team.fill("#password", "dev-password-123"); await team.click("button:has-text('Sign in')"); await team.waitForURL(base + "/");
await team.goto(base + "/admin/tenants");
check(await team.getByRole("link", { name: "Hosted CourseForges" }).isVisible(), "Admin shows Hosted CourseForges in its nav");
const item = team.locator("li", { hasText: `${slug}.lanternbay.net` });
check(await item.getByText("Waiting for you").isVisible(), "the request waits for an owner");
check(await item.getByText("Onboarding courses for our volunteer rangers.").isVisible(), "the note is shown");
await axe(team, "admin: hosted CourseForges");
await team.screenshot({ path: `${out}/admin-tenants.png` });
await item.getByRole("button", { name: "Approve" }).click();
await team.getByRole("status").filter({ hasText: "Approved" }).waitFor();
check(!!(await waitFor(() => item.getByText("Starting").isVisible(), 5000)), "approved: it's starting");
const approved = (await db.query(`SELECT status, port, "setupTokenEnc" FROM "TenantRequest" WHERE slug=$1`, [slug])).rows[0];
check(approved.status === "APPROVED" && approved.port >= 8101 && !!approved.setupTokenEnc, `approval assigns a port (${approved.port}) and a setup token`);
check(!!(await waitFor(async () => (await mails()).find((m) => m.to.includes(`rowan-${stamp}@example.test`) && decodeQp(m.raw).includes("is approved")))), "the requester hears it's approved");
await pub.goto(base + statusPath);
check((await pub.locator('[aria-current="step"]').textContent())?.includes("Ready"), "status page: being set up");

/* ---- the host agent does its part */
const work = (await (await agent("GET", "/api/internal/tenants")).json()).work;
const job = work.find((w) => w.slug === slug);
check(job?.action === "provision" && job.host === `${slug}.lanternbay.net` && job.port === approved.port && job.setup_token?.length > 20, "the agent gets a provision job with host, port and setup token");
check(job?.owner?.email === `rowan-${stamp}@example.test` && job.owner.name === "Rowan Hale" && job.owner.password_hash === row.passwordHash, "…and the owner account to create (name, email, password hash)");
check((await agent("POST", `/api/internal/tenants/${job.id}`, { status: "REMOVED" })).status === 409, "the agent can't skip ahead (APPROVED → REMOVED refused)");
check((await agent("POST", `/api/internal/tenants/${job.id}`, { status: "PROVISIONING" })).ok, "agent: PROVISIONING");
check((await agent("POST", `/api/internal/tenants/${job.id}`, { status: "READY" })).ok, "agent: READY");
const ready = await waitFor(async () => (await mails()).find((m) => m.to.includes(`rowan-${stamp}@example.test`) && decodeQp(m.raw).includes("is ready")));
const signIn = `https://${slug}.lanternbay.net/login`;
check(ready && decodeQp(ready.raw).includes(signIn) && decodeQp(ready.raw).includes("the password you chose") && !decodeQp(ready.raw).includes("setup?token"), "the ready email says to sign in with their own password");
check((await db.query(`SELECT "passwordHash" FROM "TenantRequest" WHERE slug=$1`, [slug])).rows[0].passwordHash === null, "the password hash is cleared once the install is ready");
await pub.goto(base + statusPath);
check(await pub.getByRole("heading", { name: "Your CourseForge is ready" }).isVisible(), "status page: ready");
check((await pub.getByRole("link", { name: `Sign in at ${slug}.lanternbay.net` }).getAttribute("href")) === signIn, "status page links to sign-in");
await axe(pub, "status page (ready)");
await pub.screenshot({ path: `${out}/status-ready.png` });
await team.reload();
check(await item.getByText("Live").isVisible(), "admin shows it live");

/* ---- the new install's owner-creation route (here: an install that already has accounts) */
const boot = (body, secret = process.env.INTERNAL_SECRET) => fetch(base + "/api/internal/bootstrap-owner", { method: "POST", headers: { "x-internal-secret": secret ?? "", "content-type": "application/json" }, body: JSON.stringify(body) });
const hash = row.passwordHash;
check((await boot({ name: "X", email: "x@example.test", password_hash: hash }, "wrong-wrong-wrong-wrong-wrong-wrong")).status === 404, "bootstrap-owner 404s without the install's secret");
check((await boot({ name: "X", email: "x@example.test", password_hash: "plaintext" })).status === 400, "…refuses anything but a password hash");
check((await boot({ name: "X", email: "x@example.test", password_hash: hash })).status === 409, "…refuses once the install has accounts");
check((await (await boot({ name: "AJ", email: "owner@courseforge.local", password_hash: hash })).json()).existed === true, "…and treats a retry for the existing owner as done");

/* ---- decline */
const other = `ember-${stamp}`;
await db.query(`INSERT INTO "TenantRequest"(id, slug, "orgName", name, email, "statusHash", "updatedAt") VALUES ($1, $2, 'Ember Co', 'Sam', $3, $4, now())`, [`t-${stamp}`, other, `sam-${stamp}@example.test`, `hash-${stamp}`]);
await team.reload();
const oItem = team.locator("li", { hasText: `${other}.lanternbay.net` });
await oItem.getByRole("button", { name: "Decline…" }).click();
await oItem.locator("input").fill("We're only taking nonprofits for now.");
await oItem.getByRole("button", { name: "Decline", exact: true }).click();
await team.getByRole("status").filter({ hasText: "Declined" }).waitFor();
const dMail = await waitFor(async () => (await mails()).find((m) => m.to.includes(`sam-${stamp}@example.test`)));
check(dMail && decodeQp(dMail.raw).includes("only taking nonprofits"), "declining emails the reason");
check((await db.query(`SELECT status FROM "TenantRequest" WHERE slug=$1`, [other])).rows[0].status === "REJECTED", "declined is stored");

/* ---- remove (typed confirmation) */
await item.getByRole("button", { name: "Remove…" }).click();
await item.locator("input").fill("nope");
await item.getByRole("button", { name: "Remove for good" }).click();
check(!!(await waitFor(async () => (await team.getByRole("status").textContent())?.includes(`Type ${slug}`), 5000)), "remove needs the address typed");
await item.locator("input").fill(slug);
await item.getByRole("button", { name: "Remove for good" }).click();
await team.getByRole("status").filter({ hasText: "Removing" }).waitFor();
const rjob = (await (await agent("GET", "/api/internal/tenants")).json()).work.find((w) => w.slug === slug);
check(rjob?.action === "remove" && !rjob.setup_token, "the agent gets a remove job (no setup token)");
check((await agent("POST", `/api/internal/tenants/${rjob.id}`, { status: "REMOVED" })).ok, "agent: REMOVED");
const gone = (await db.query(`SELECT status, port, "setupTokenEnc" FROM "TenantRequest" WHERE slug=$1`, [slug])).rows[0];
check(gone.status === "REMOVED" && gone.port === null && gone.setupTokenEnc === null, "a removed install gives back its port and setup token");
await pub.goto(base + statusPath);
check(await pub.getByText("This CourseForge has been removed.").isVisible(), "status page: removed");

/* ---- a freed address can be asked for again; capacity is enforced */
await pub.goto(base + "/signup");
await pub.fill("#orgName", "Fernwood Again");
await pub.fill("#slug", slug);
check(!!(await waitFor(async () => (await pub.locator("#slug-help").textContent())?.includes(`${slug}.lanternbay.net`), 5000)), "a removed install's address is free again");
const ids = [];
for (let i = 0; i < 4; i++) {
  const id = `cap-${stamp}-${i}`;
  ids.push(id);
  await db.query(`INSERT INTO "TenantRequest"(id, slug, "orgName", name, email, "statusHash", status, port, "updatedAt") VALUES ($1, $2, 'Cap', 'Cap', $3, $4, $5, $6, now())`, [id, `cap-${stamp}-${i}`, `cap${i}-${stamp}@example.test`, `caph-${stamp}-${i}`, i < 3 ? "READY" : "PENDING", i < 3 ? 9000 + i : null]);
}
await team.reload();
check(await team.getByText("3 of 3").isVisible(), "the page shows installs in use against the limit");
check(await team.locator("li", { hasText: `cap-${stamp}-3.lanternbay.net` }).getByRole("button", { name: "Approve" }).isDisabled(), "Approve is off at the limit");

/* ---- the agent's nightly backup report */
check((await agent("POST", "/api/internal/backups", { results: ["main: ok 1 KB"] }, "wrong-secret-wrong-secret-wrong-secret-1234")).status === 404, "the backup report needs the agent secret");
check((await agent("POST", "/api/internal/backups", { results: [] })).status === 400, "…and some results");
await fetch(`${MOCK}/__reset`, { method: "POST" });
check((await agent("POST", "/api/internal/backups", { results: ["main: ok 380 KB"] })).ok, "a clean night is accepted");
await new Promise((r) => setTimeout(r, 1500));
check(!(await mails()).some((m) => decodeQp(m.raw).includes("backup")), "…and nobody is emailed about it");
check((await agent("POST", "/api/internal/backups", { results: ["main: ok 380 KB", `tenant-${stamp}: FAILED db is down`] })).ok, "a night with a failure is accepted");
const bMail = await waitFor(async () => (await mails()).find((m) => decodeQp(m.raw).includes("1 of 2 databases not backed up")));
check(!!bMail && decodeQp(bMail.raw).includes(`tenant-${stamp}: FAILED db is down`), "owners are told which backup failed");
check((await db.query(`SELECT count(*)::int n FROM "AuditEvent" WHERE action='backup.failed' AND detail::text LIKE $1`, [`%tenant-${stamp}%`])).rows[0].n === 1, "…and it's in the audit log");

await db.query(`DELETE FROM "TenantRequest" WHERE email LIKE '%@example.test'`);
await browser.close();
await db.end();
console.log(failures ? `\n${failures} failure(s)` : "\nall passed");
process.exit(failures ? 1 : 0);
