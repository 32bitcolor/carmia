// Local only (as two-factor.e2e.mjs). An owner requires two-factor sign-in: they need it themselves first → a signed-in
// editor meets the set-up page at the next click, and not one page or API route opens before that → their AI and
// Carmia Capture connection waits, and says why → setting it up lets them carry on where they were going → it can't be
// turned off → an owner resets a locked-out member → switching organization can't get around it → the server command.
// Usage: node tests/two-factor-required.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { execFileSync } from "node:child_process";
import { createHash, createHmac, randomBytes, scryptSync } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(base)) {
  console.log("- two-factor-required e2e skipped (local only): it changes an organization's policy and writes to the database");
  process.exit(0);
}
const out = process.argv[2];
const url = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge";
const db = new pg.Client({ connectionString: url });
await db.connect();
let failures = 0;
const check = (ok, msg) => (console.log(`${ok ? "✓" : "✗"} ${msg}`), ok || failures++);
const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const axe = async (p, label) => {
  await p.waitForTimeout(400);
  const v = (await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  check(!v.length, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes[0].target.join(" ")}`).join("; ")})` : ""}`);
};
const code = (secret) => {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const key = Buffer.from([...secret].map((c) => A.indexOf(c).toString(2).padStart(5, "0")).join("").match(/.{8}/g).map((b) => parseInt(b, 2)));
  const n = Buffer.alloc(8);
  n.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac("sha1", key).update(n).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
};

const run = randomBytes(4).toString("hex");
const password = `require-pass-${run}`;
const hash = (p) => { const s = randomBytes(16); return `scrypt$${s.toString("base64")}$${scryptSync(p, s, 64).toString("base64")}`; };
const org = (await db.query('SELECT id FROM "Organization" ORDER BY "createdAt" LIMIT 1')).rows[0].id;
const before = (await db.query('SELECT "mfaRequired" m FROM "OrgSettings" WHERE id=$1', [org])).rows[0]?.m ?? "off";
const hasId = (await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name='Membership' AND column_name='id'`)).rowCount;
const join_ = (u, o, role) => db.query(`INSERT INTO "Membership" (${hasId ? "id, " : ""}"orgId","userId",role) VALUES (${hasId ? `'${randomBytes(8).toString("hex")}', ` : ""}$1,$2,$3)`, [o, u, role]);
const person = async (n, role) => {
  const u = { id: `rq${n}${run}`, email: `rq-${n}-${run}@courseforge.test`, name: `Rae ${n}` };
  await db.query('INSERT INTO "User" (id,email,name,"passwordHash") VALUES ($1,$2,$3,$4)', [u.id, u.email, u.name, hash(password)]);
  await join_(u.id, org, role);
  return u;
};
const owner = await person("owner", "OWNER"), ed = await person("ed", "EDITOR");
const token = `cf_${randomBytes(32).toString("base64url")}`;
await db.query(`INSERT INTO "ApiToken" (id,"orgId",name,"tokenHash",prefix,kind,"userId") VALUES ($1,$2,'e2e',$3,'cf_e2e','PERSONAL',$4)`, [`tk${run}`, org, createHash("sha256").update(token).digest("hex"), ed.id]);
const mcp = () => fetch(`${base}/mcp`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
const capture = () => fetch(`${base}/api/captures/session`, { headers: { authorization: `Bearer ${token}` } });

const browser = await browserType.launch();
const open = async () => (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const signIn = async (p, u, next) => {
  await p.goto(`${base}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await p.fill("#email", u.email);
  await p.fill("#password", password);
  await p.getByRole("button", { name: "Sign in" }).click();
};
const card = (p) => p.locator("section", { hasText: "Two-factor sign-in" }).last();
/** Set up an authenticator app; returns its key. */
const setUp = async (p) => {
  await p.getByRole("button", { name: "Set up an app" }).click();
  await card(p).getByLabel("Current password").fill(password);
  await card(p).getByRole("button", { name: "Continue" }).click();
  await p.getByRole("img", { name: /QR code/ }).waitFor();
  const secret = (await p.locator("code").first().innerText()).replace(/\s/g, "");
  await p.getByLabel("6-digit code from the app").fill(code(secret));
  await p.getByRole("button", { name: "Turn on two-factor" }).click();
  await p.getByLabel("I've saved these codes").check();
  await p.getByRole("button", { name: "Done" }).click();
  return secret;
};
const cookies = async (p) => (await p.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
const sessionCookie = async (p) => (await p.context().cookies()).find((c) => c.name === "cf_session");

try {
  const o = await open(), e = await open();
  await signIn(o, owner);
  await o.waitForURL(`${base}/`);
  await signIn(e, ed);
  await e.waitForURL(`${base}/`);
  check((await mcp()).status === 200 && (await capture()).status === 200, "the editor's connection works");

  const require_ = async (who) => {
    await o.goto(`${base}/admin/settings`);
    await o.getByLabel(/Require two-factor sign-in/).selectOption(who);
    await o.locator("form", { has: o.locator("#f-mfaRequired") }).getByRole("button", { name: /Save/ }).click();
  };
  await require_("everyone");
  await o.getByText("Set up two-factor sign-in for yourself first").waitFor();
  check((await db.query('SELECT "mfaRequired" m FROM "OrgSettings" WHERE id=$1', [org])).rows[0].m === before, "an owner without it can't require it");
  await o.goto(`${base}/settings/account?tab=security`);
  await setUp(o);
  await o.getByText("Two-factor sign-in is on.").waitFor();
  await o.getByText("10 left").waitFor(); // the page has reloaded: WebKit goes back to it if we leave before that
  await o.goto(`${base}/admin/settings`);
  await o.getByText(/don't have it|doesn't have it/).waitFor();
  await axe(o, "settings");
  await require_("everyone");
  await o.waitForFunction(() => document.querySelector("#f-mfaRequired")?.value === "everyone");
  for (let i = 0; i < 20 && (await db.query('SELECT "mfaRequired" m FROM "OrgSettings" WHERE id=$1', [org])).rows[0].m !== "everyone"; i++) await o.waitForTimeout(200);

  /* ------------------------------------------------ everyone who's signed in, at their next click */
  await e.goto(`${base}/images`);
  await e.waitForURL("**/two-factor?next=%2Fimages");
  check(true, "a signed-in editor meets the set-up page at their next click");
  await axe(e, "set-up page");
  await shot(e, "required");

  // Every API route there is: a session that must set two-factor up gets exactly what a made-up session gets.
  const root = join(import.meta.dirname, "../src/app");
  const routes = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /(^|\/)route\.ts$/.test(f));
  const c = await cookies(e);
  const odd = [];
  let asked = 0;
  for (const f of routes) {
    const src = readFileSync(join(root, f), "utf8");
    const path = "/" + f.replace(/\/?route\.ts$/, "").replace(/\[\.\.\.\w+\]|\[\w+\]/g, "x");
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      if (!new RegExp(`export (async function|const|function) ${method}\\b|export \\{[^}]*\\b${method}\\b`).test(src)) continue;
      asked++;
      const ask = (headers) => fetch(base + path, { method, redirect: "manual", headers: { "content-type": "application/json", ...headers }, ...(method !== "GET" && { body: "{}" }) });
      const [s, n] = [await ask({ cookie: c }), await ask({ cookie: "cf_session=made-up" })];
      const [a, b] = [await s.text(), await n.text()];
      if (s.status !== n.status || a.includes(ed.email) || (s.status === 200 && a !== b && !/health|jwks/.test(path))) odd.push(`${method} ${path}: ${n.status} for a made-up session, ${s.status} for them`);
    }
  }
  check(asked > 60 && !odd.length, `${asked} API routes and methods open nothing${odd.length ? `: ${odd.slice(0, 6).join("; ")}` : ""}`);
  const pages = ["/", "/captures", "/brand", "/analytics", "/notifications", "/settings/account", "/settings/connections", "/admin", "/welcome"];
  const seen = [];
  for (const p of pages) if (!(await fetch(base + p, { redirect: "manual", headers: { cookie: c } })).headers.get("location")?.includes("/two-factor")) seen.push(p);
  check(!seen.length, `nor do pages${seen.length ? `: ${seen.join(", ")}` : ""}`);
  const [m, k] = [await mcp(), await capture()];
  check(m.status === 401 && /requires two-factor/.test(await m.text()), "their AI connection waits, and says why");
  check(k.status === 401 && /requires two-factor/.test(await k.text()), "so does Carmia Capture");

  const secret = await setUp(e);
  await e.waitForURL(`${base}/images`);
  check(true, "once it's set up, they go where they were going");
  check((await mcp()).status === 200 && (await capture()).status === 200, "and their connections work again, with nothing to reconnect");

  /* ------------------------------------------------ it stays on */
  await e.goto(`${base}/settings/account?tab=security`);
  await e.getByRole("button", { name: "Turn off two-factor" }).click();
  await card(e).getByLabel("Current password").fill(password);
  await db.query('UPDATE "TotpFactor" SET "lastStep"=0 WHERE "userId"=$1', [ed.id]);
  await card(e).getByLabel(/Two-factor code/).fill(code(secret));
  await card(e).getByRole("button", { name: "Turn off two-factor" }).click();
  await e.getByText(/requires two-factor sign-in, so it can't be turned off/).waitFor();
  check((await db.query('SELECT 1 FROM "TotpFactor" WHERE "userId"=$1', [ed.id])).rowCount === 1, "it can't be turned off while it's required");

  /* ------------------------------------------------ locked out: an owner resets it */
  await o.goto(`${base}/admin/members`);
  await o.getByLabel("Search members").fill(ed.email);
  await o.getByRole("row", { name: new RegExp(ed.name) }).getByText("Two-factor on").filter({ visible: true }).waitFor();
  await o.getByRole("button", { name: `Actions for ${ed.name}` }).click();
  await o.getByRole("menuitem", { name: "Reset two-factor" }).click();
  await axe(o, "reset panel");
  await shot(o, "reset");
  await o.getByRole("button", { name: "Reset two-factor" }).click();
  await o.getByText(/can sign in with their password alone/).waitFor();
  await e.goto(`${base}/`);
  check(e.url().includes("/login"), "a reset signs the member out");
  await signIn(e, ed, "/brand");
  await e.waitForURL("**/two-factor?next=%2Fbrand");
  check(true, "their password gets them in as far as setting it up again");
  await e.goto(`${base}/login`);
  check(e.url().includes("/two-factor"), "and the sign-in page leads there too");
  await e.getByRole("button", { name: "Sign out" }).click();
  await e.waitForURL("**/login");
  check(!(await sessionCookie(e)), "they can sign out instead");

  /* ------------------------------------------------ another organization that doesn't ask */
  const org2 = `org2${run}`;
  await db.query('INSERT INTO "Organization" (id,name,slug) VALUES ($1,$2,$3)', [org2, "Second Org", `second-${run}`]);
  await join_(ed.id, org2, "EDITOR");
  await db.query('UPDATE "Session" SET "orgId"=$1 WHERE "userId"=$2', [org2, ed.id]);
  await signIn(e, ed);
  await e.waitForURL(`${base}/`);
  check(true, "in an organization that doesn't require it, they work as before");
  await db.query('UPDATE "Session" SET "orgId"=$1 WHERE "userId"=$2 AND "revokedAt" IS NULL', [org, ed.id]); // what the switcher does
  await e.goto(`${base}/images`);
  check(e.url().includes("/two-factor"), "switching to the one that does asks for it then");
  await db.query('DELETE FROM "Membership" WHERE "orgId"=$1', [org2]);

  /* ------------------------------------------------ owners only */
  await require_("owners");
  for (let i = 0; i < 20 && (await db.query('SELECT "mfaRequired" m FROM "OrgSettings" WHERE id=$1', [org])).rows[0].m !== "owners"; i++) await o.waitForTimeout(200);
  await e.goto(`${base}/images`);
  check(new URL(e.url()).pathname === "/images", "required of owners only, editors carry on");

  /* ------------------------------------------------ carmia reset-two-factor, as the server runs it */
  const script = readFileSync(join(import.meta.dirname, "../../../deploy/selfhost/carmia"), "utf8");
  const sql = /<<'SQL'\n([\s\S]*?)\nSQL\n/.exec(script)[1];
  const psql = process.env.PSQL ? process.env.PSQL.split(" ") : ["psql"];
  let found = null;
  try {
    found = execFileSync(psql[0], [...psql.slice(1), ...(process.env.PSQL ? [] : [url]), "-qtA", "-v", "ON_ERROR_STOP=1", "-v", `email=${owner.email.toUpperCase()}`], { input: sql, encoding: "utf8" });
  } catch (x) {
    if (x.code !== "ENOENT") throw x;
    console.log("- no psql here: the server command isn't checked");
  }
  if (found !== null) {
    const gone = (await db.query('SELECT 1 FROM "TotpFactor" WHERE "userId"=$1 UNION ALL SELECT 1 FROM "RecoveryCode" WHERE "userId"=$1 UNION ALL SELECT 1 FROM "Session" WHERE "userId"=$1 AND "revokedAt" IS NULL', [owner.id])).rowCount === 0;
    check(/found/.test(found) && gone, "the server command lets a locked-out owner back in, and signs them out everywhere");
    const nobody = execFileSync(psql[0], [...psql.slice(1), ...(process.env.PSQL ? [] : [url]), "-qtA", "-v", "ON_ERROR_STOP=1", "-v", `email='; DROP TABLE "User"; --`], { input: sql, encoding: "utf8" });
    check(!/found/.test(nobody) && (await db.query('SELECT 1 FROM "User" LIMIT 1')).rowCount === 1, "an address that's really SQL does nothing");
  }
  const log = (await db.query('SELECT action FROM "AuditEvent" WHERE "targetId"=ANY($1)', [[ed.id, owner.id]])).rows.map((r) => r.action);
  check(log.filter((x) => x === "member.two-factor-reset").length >= (found === null ? 1 : 2), "resets are in the audit log");
} catch (x) {
  console.log(`✗ stopped: ${x.message.split("\n").slice(0, 4).join(" | ")}`);
  failures++;
} finally {
  await browser.close();
  await db.query('UPDATE "OrgSettings" SET "mfaRequired"=$2 WHERE id=$1', [org, before]);
  await db.query('DELETE FROM "User" WHERE id=ANY($1)', [[owner.id, ed.id]]);
  await db.query('DELETE FROM "Organization" WHERE id=$1', [`org2${run}`]);
  await db.end();
}
console.log(failures ? `${failures} failed` : "two-factor-required e2e passed");
process.exit(failures ? 1 : 0);
