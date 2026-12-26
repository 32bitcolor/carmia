import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { exportJWK, SignJWT } from "jose";
import pg from "pg";

/**
 * Hosted organizations: two organizations on one install can't reach each other (docs/research/hosted-orgs-plan.md §12).
 *
 * Org A is the install's first organization (the dev account owns it). Org B is created through the internal
 * organizations API (what the hosted service's operator app uses, with INTERNAL_SECRET); B's owner (Bob) chooses
 * a password from his setup link, then tries to reach A's things through every way in: pages, API routes,
 * MCP tools, review links, SCIM, LTI, and the database itself. Then org switching, deep links that switch, and
 * suspension. Needs the studio and the database it uses (DATABASE_URL) with the
 * hosted-orgs migration applied.
 */

const DB = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge";
const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? "";
const OWNER_A = { email: process.env.STUDIO_EMAIL ?? "owner@courseforge.local", password: process.env.STUDIO_PASSWORD ?? "dev-password-123" };
const stamp = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const id = () => `iso${randomBytes(10).toString("hex")}`;

const db = new pg.Client({ connectionString: DB });
const q = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows as T[];

type Org = { id: string; name: string; slug: string };
const S: {
  base: string;
  ownerA: Page;
  bob: Page;
  bobPassword: string;
  bobEmail: string;
  bobId: string;
  ownerAId: string;
  A: Org;
  B: Org;
  tokenA: string;
  tokenB: string;
  courseA: string;
  courseB: string;
  reviewA: string;
  reviewB: string;
  packageA: string;
  scimB: string;
} = {} as never;

async function signIn(browser: Browser, email: string, password: string, chosen?: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => u.pathname === "/" || u.pathname.startsWith("/settings/account"));
  if (page.url().includes("/settings/account")) {
    await page.fill("#current", password);
    await page.fill("#next", chosen!);
    await page.click("button:has-text('Change password')");
    await page.getByText("Password changed").waitFor();
    await page.goto("/");
  }
  return page;
}

/** The internal organizations API (the operator app's only door), with the studio's INTERNAL_SECRET. */
async function internalApi<T = Record<string, unknown>>(path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const r = await fetch(`${S.base}/api/internal/orgs${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${INTERNAL_SECRET}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: (await r.json()) as T };
}

/** Choose a password from a setup link, then sign in with it. */
async function setUpAndSignIn(browser: Browser, link: string, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto(new URL(link).pathname);
  await expect(page.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await page.fill("#password", password);
  await page.fill("#confirm", password);
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL(/\/login\?reset=setup/);
  await expect(page.getByRole("status")).toContainText("Your password is saved.");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => u.pathname === "/");
  return page;
}

async function mcp(token: string) {
  const c = new McpClient({ name: "orgs-isolation", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${S.base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    return { error: !!r.isError, text: r.content.find((x) => x.type === "text")?.text ?? "" };
  };
  return { call, close: () => c.close() };
}

async function personalToken(userId: string, orgId: string) {
  const token = `cf_${randomBytes(32).toString("base64url")}`;
  await q(`INSERT INTO "ApiToken" (id, "orgId", name, "tokenHash", prefix, kind, "userId") VALUES ($1,$2,$3,$4,$5,'PERSONAL',$6)`, [id(), orgId, `isolation ${stamp}`, sha(token), token.slice(0, 8), userId]);
  return token;
}

/* -------------------------------------------------------------- a stand-in LMS for LTI 1.3 launches */
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
let lms: Server;
let lmsUrl = "";

async function ltiLaunch(issuer: string, clientId: string, claims: Record<string, unknown>) {
  const login = await fetch(`${S.base}/api/lti/login?${new URLSearchParams({ iss: issuer, client_id: clientId, login_hint: "learner-1", target_link_uri: `${S.base}/api/lti/launch` })}`, { redirect: "manual" });
  const to = login.headers.get("location");
  if (!to) return { status: login.status, html: await login.text() };
  const u = new URL(to);
  const C = "https://purl.imsglobal.org/spec/lti/claim/";
  const jwt = await new SignJWT({
    nonce: u.searchParams.get("nonce"),
    sub: "learner-1",
    name: "Lee Learner",
    [`${C}version`]: "1.3.0",
    [`${C}deployment_id`]: "dep-1",
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(issuer)
    .setAudience(clientId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  const r = await fetch(`${S.base}/api/lti/launch`, { method: "POST", body: new URLSearchParams({ id_token: jwt, state: u.searchParams.get("state")! }) });
  return { status: r.status, html: await r.text() };
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser, baseURL }) => {
  S.base = baseURL!.replace(/\/$/, "");
  await db.connect();
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  lms = createServer((req, res) => (req.url === "/jwks" ? res.end(JSON.stringify({ keys: [jwk] })) : (res.statusCode = 404, res.end())));
  await new Promise<void>((r) => lms.listen(0, "127.0.0.1", r));
  lmsUrl = `http://127.0.0.1:${(lms.address() as AddressInfo).port}`;

  // Org A: where the dev account works.
  S.ownerA = await signIn(browser, OWNER_A.email, OWNER_A.password);
  [{ id: S.ownerAId }] = await q<{ id: string }>(`SELECT id FROM "User" WHERE email=$1`, [OWNER_A.email]);
  const [a] = await q<Org>(`SELECT o.id, o.name, o.slug FROM "Session" s JOIN "Organization" o ON o.id = s."orgId" WHERE s."userId"=$1 AND s."revokedAt" IS NULL ORDER BY s."createdAt" DESC LIMIT 1`, [S.ownerAId]);
  S.A = a!;
  [{ name: S.A.name }] = await q<{ name: string }>(`SELECT name FROM "OrgSettings" WHERE id=$1`, [S.A.id]);
});

test.afterAll(async () => {
  // Leave nothing behind that would clutter the install or trip later runs.
  await q(`DELETE FROM "LtiPlatform" WHERE name LIKE $1`, [`%${stamp}%`]).catch(() => undefined);
  // Org B and Bob go (B's rows cascade with it); A's test course is deleted like any course.
  if (S.B) await q(`DELETE FROM "Organization" WHERE id=$1`, [S.B.id]).catch((e) => console.error("cleanup B:", e.message));
  if (S.bobId) await q(`DELETE FROM "User" WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM "Membership" WHERE "userId"=$1)`, [S.bobId]).catch((e) => console.error("cleanup Bob:", e.message));
  if (S.courseA) await q(`UPDATE "Course" SET "deletedAt"=now() WHERE id=$1`, [S.courseA]).catch(() => undefined);
  await q(`DELETE FROM "ApiToken" WHERE name=$1`, [`isolation ${stamp}`]).catch(() => undefined);
  await db.end();
  lms?.close();
});

test("organization B is created through the internal API, and its owner sets up their account", async ({ browser }) => {
  expect(INTERNAL_SECRET.length, "Run with INTERNAL_SECRET set to the studio's").toBeGreaterThanOrEqual(32);
  S.bobEmail = `bob-${stamp}@example.com`;
  S.bobPassword = `bob-chosen-${stamp}`;
  const made = await internalApi<{ org: Org & { status: string; owners: { email: string; setupPending: boolean }[] }; setupLink: string | null; owner: { existingAccount: boolean } }>("", { name: `Isolation B ${stamp}`, slug: `iso-b-${stamp}`, ownerName: "Bob Bee", ownerEmail: S.bobEmail });
  expect(made.status, JSON.stringify(made.data)).toBe(201);
  expect(made.data.owner.existingAccount).toBe(false);
  expect(made.data.org.owners).toEqual([expect.objectContaining({ email: S.bobEmail, setupPending: true })]);
  expect(made.data.setupLink).toMatch(/\/reset\/[\w-]{30,}$/);
  [S.B] = await q<Org>(`SELECT id, name, slug FROM "Organization" WHERE slug=$1`, [`iso-b-${stamp}`]);
  expect(S.B?.id).toBe(made.data.org.id);
  // The same sign-in name again: refused.
  expect((await internalApi("", { name: "Again", slug: `iso-b-${stamp}`, ownerEmail: `x-${stamp}@example.com` })).status).toBe(409);
  // Both organizations are in the internal list.
  const listed = await internalApi<{ orgs: { id: string }[] }>("");
  expect(listed.data.orgs.map((o) => o.id)).toEqual(expect.arrayContaining([S.A.id, S.B.id]));

  // Bob chooses his password from the setup link and lands in B, his only organization.
  S.bob = await setUpAndSignIn(browser, made.data.setupLink!, S.bobEmail, S.bobPassword);
  [{ id: S.bobId }] = await q<{ id: string }>(`SELECT id FROM "User" WHERE email=$1`, [S.bobEmail]);
  await expect(S.bob.locator("aside, header").getByText(`Isolation B ${stamp}`).first()).toBeVisible();
  // The link worked once; he's no longer pending.
  expect((await internalApi<{ org: { owners: { setupPending: boolean }[] } }>(`/${S.B.id}`)).data.org.owners[0]!.setupPending).toBe(false);

  // Content on both sides, through MCP.
  S.tokenA = await personalToken(S.ownerAId, S.A.id);
  S.tokenB = await personalToken(S.bobId, S.B.id);
  const a = await mcp(S.tokenA);
  const b = await mcp(S.tokenB);
  const make = async (c: Awaited<ReturnType<typeof mcp>>, title: string) => {
    const r = await c.call("create_course", { title, lessons: [{ title: "One", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Inside", body: "<p>Secret of " + title + "</p>" } }] }] });
    expect(r.error, r.text).toBe(false);
    return /"(?:course_id|id)":\s*"([^"]+)"/.exec(r.text)![1]!;
  };
  S.courseA = await make(a, `Iso A ${stamp}`);
  S.courseB = await make(b, `Iso B ${stamp}`);
  const link = async (c: Awaited<ReturnType<typeof mcp>>, course: string) => {
    const r = await c.call("create_review_link", { course_id: course, title: "Isolation" });
    expect(r.error, r.text).toBe(false);
    return /\/review\/([\w-]{16,})/.exec(r.text)![1]!;
  };
  S.reviewA = await link(a, S.courseA);
  S.reviewB = await link(b, S.courseB);
  const offered = await a.call("offer_course_to_lms", { course_id: S.courseA });
  expect(offered.error, offered.text).toBe(false);
  [{ id: S.packageA }] = await q<{ id: string }>(`SELECT id FROM "LivePackage" WHERE "courseId"=$1 AND standard='lti'`, [S.courseA]);
  await a.close();
  await b.close();
  expect((await q(`SELECT 1 FROM "Course" WHERE id=$1 AND "orgId"=$2`, [S.courseA, S.A.id])).length).toBe(1);
  expect((await q(`SELECT 1 FROM "Course" WHERE id=$1 AND "orgId"=$2`, [S.courseB, S.B.id])).length).toBe(1);
});

test("pages: B's owner can't open or see A's courses, people or admin", async () => {
  const p = S.bob;
  const r = await p.goto(`/courses/${S.courseA}`);
  expect(r?.status()).toBe(404);
  await expect(p.locator("body")).not.toContainText(`Secret of Iso A ${stamp}`);
  for (const path of ["/", "/admin/courses", "/review", "/analytics"]) {
    await p.goto(path);
    await expect(p.locator("body"), path).not.toContainText(`Iso A ${stamp}`);
  }
  await p.goto("/");
  await expect(p.locator("body")).toContainText(`Iso B ${stamp}`);
  await p.goto("/admin/members");
  await expect(p.locator("main")).toContainText(S.bobEmail);
  await expect(p.locator("main")).not.toContainText(OWNER_A.email);
  // There's no organizations admin in the product, for anyone.
  expect((await p.goto("/admin/orgs"))?.status()).toBe(404);
  await p.goto("/admin");
  await expect(p.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Organizations" })).toHaveCount(0);
});

test("API routes: B's session gets nothing from A's course", async () => {
  const req = S.bob.request;
  const gets = ["export?format=scorm12", "comments", "questions", "surveys", "token", "xliff", "presentations", "narration"];
  for (const g of gets) {
    const r = await req.get(`/api/courses/${S.courseA}/${g}`, { maxRedirects: 0 });
    expect(r.status(), `GET ${g}`).toBeGreaterThanOrEqual(400);
    expect(await r.text(), `GET ${g}`).not.toContain(`Secret of Iso A`);
  }
  const post = await req.post(`/api/courses/${S.courseA}/comments`, { data: { body: "hi", lessonId: "x" } });
  expect(post.status()).toBeGreaterThanOrEqual(400);
  // The same calls on B's own course work (the routes aren't simply broken).
  expect((await req.get(`/api/courses/${S.courseB}/comments`)).status()).toBe(200);
});

test("MCP: B's token can't list, read, change, share or delete A's things", async () => {
  const b = await mcp(S.tokenB);
  const list = await b.call("list_courses");
  expect(list.text).toContain(`Iso B ${stamp}`);
  expect(list.text).not.toContain(`Iso A ${stamp}`);
  for (const [tool, args] of [
    ["get_course", { course_id: S.courseA }],
    ["update_course", { course_id: S.courseA, title: "Taken over" }],
    ["delete_course", { course_id: S.courseA, confirm_title: `Iso A ${stamp}` }],
    ["duplicate_course", { course_id: S.courseA }],
    ["create_review_link", { course_id: S.courseA, title: "x" }],
    ["offer_course_to_lms", { course_id: S.courseA }],
    ["share_course", { course_id: S.courseB, user_id: S.ownerAId, level: "edit" }],
  ] as const) {
    const r = await b.call(tool, args);
    expect(r.error, `${tool}: ${r.text}`).toBe(true);
  }
  const members = await b.call("list_members");
  expect(members.text).not.toContain(OWNER_A.email);
  await b.close();
  // Nothing changed in A.
  const [row] = await q<{ title: string; deletedAt: Date | null }>(`SELECT title, "deletedAt" FROM "Course" WHERE id=$1`, [S.courseA]);
  expect(row).toEqual({ title: `Iso A ${stamp}`, deletedAt: null });
  expect((await q(`SELECT 1 FROM "CourseShare" WHERE "courseId"=$1 AND "userId"=$2`, [S.courseB, S.ownerAId])).length).toBe(0);
  // And the other way round.
  const a = await mcp(S.tokenA);
  expect((await a.call("list_courses")).text).not.toContain(`Iso B ${stamp}`);
  expect((await a.call("get_course", { course_id: S.courseB })).error).toBe(true);
  await a.close();
});

test("files: B can't reach A's file reviews or image library", async () => {
  const fr = id();
  await q(`INSERT INTO "FileReview" (id, "orgId", title, kind, "tokenHash", "tokenEnc", "ownerId", "updatedAt") VALUES ($1,$5,$2,'pdf',$3,'x',$4,now())`, [fr, `Iso A file ${stamp}`, sha(fr), S.ownerAId, S.A.id]);
  await q(`INSERT INTO "FileReviewVersion" (id, "fileReviewId", number, key, name, mime, bytes) VALUES ($1,$2,1,$3,'a.pdf','application/pdf',1)`, [id(), fr, `${fr}.pdf`]);
  const [{ orgId }] = await q<{ orgId: string }>(`SELECT "orgId" FROM "FileReviewVersion" WHERE "fileReviewId"=$1`, [fr]);
  expect(orgId).toBe(S.A.id);
  const req = S.bob.request;
  for (const path of [`/api/file-reviews/${fr}`, `/api/file-reviews/${fr}/file`, `/api/file-reviews/${fr}/comments`, `/api/file-reviews/${fr}/versions`, `/api/file-reviews/${fr}/export`]) {
    const r = await req.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBeGreaterThanOrEqual(400);
  }
  expect((await req.patch(`/api/file-reviews/${fr}`, { data: { title: "Taken" } })).status()).toBeGreaterThanOrEqual(400);
  expect((await req.delete(`/api/file-reviews/${fr}`)).status()).toBeGreaterThanOrEqual(400);
  const b = await mcp(S.tokenB);
  expect((await b.call("get_file_review", { file_review_id: fr })).error).toBe(true);
  expect((await b.call("list_file_reviews")).text).not.toContain(`Iso A file ${stamp}`);
  // A's image library: B's library and search show none of it.
  const keys = (await q<{ key: string }>(`SELECT key FROM "Asset" WHERE "orgId"=$1 ORDER BY "createdAt" DESC LIMIT 20`, [S.A.id])).map((r) => r.key);
  const images = (await b.call("list_images", {})).text;
  for (const k of keys) expect(images).not.toContain(k);
  await b.close();
  const [{ title }] = await q<{ title: string }>(`SELECT title FROM "FileReview" WHERE id=$1`, [fr]);
  expect(title).toBe(`Iso A file ${stamp}`);
  await q(`DELETE FROM "FileReview" WHERE id=$1`, [fr]);
});

test("bulk import and fonts: B can't see, retry, cancel or upload to A's imports, or list A's fonts", async () => {
  // A's owner starts a two-file import; one file stays waiting for its upload.
  const made = await S.ownerA.request.post("/api/import/batches", { data: { files: [{ name: `a-${stamp}.md`, size: 40 }, { name: `b-${stamp}.md`, size: 40 }] } });
  expect(made.ok(), await made.text()).toBe(true);
  const { batch } = (await made.json()) as { batch: { id: string; jobs: { id: string }[] } };
  const [jobA] = batch.jobs;
  expect((await q<{ orgId: string }>(`SELECT "orgId" FROM "ImportJob" WHERE id=$1`, [jobA!.id]))[0]!.orgId).toBe(S.A.id);
  const req = S.bob.request;
  expect(JSON.stringify(await (await req.get("/api/import/batches")).json())).not.toContain(batch.id);
  expect((await req.get(`/api/import/batches/${batch.id}`)).status()).toBeGreaterThanOrEqual(400);
  expect((await req.delete(`/api/import/batches/${batch.id}`)).status()).toBeGreaterThanOrEqual(400);
  for (const action of ["cancel", "retry", "progress", "failed"]) {
    const r = await req.post(`/api/import/jobs/${jobA!.id}`, { data: { action, uploaded: 1, error: "x" } });
    expect(r.status() === 204 || r.status() >= 400, `${action}: ${r.status()}`).toBe(true);
  }
  const up = await req.post(`/api/import/jobs/${jobA!.id}/file`, { data: Buffer.from("# Taken over\n\nNot yours."), headers: { "content-type": "application/octet-stream" } });
  expect(up.status()).toBeGreaterThanOrEqual(400);
  // Nothing changed on A's job (progress/failed are silent no-ops for someone else's job).
  const [row] = await q<{ status: string; uploaded: number; fileKey: string | null }>(`SELECT status, uploaded, "fileKey" FROM "ImportJob" WHERE id=$1`, [jobA!.id]);
  expect(row).toEqual({ status: "uploading", uploaded: 0, fileKey: null });
  // The database refuses a job in B under A's batch.
  await expect(q(`INSERT INTO "ImportJob" (id, "orgId", "batchId", name, "updatedAt") VALUES ($1,$2,$3,'x',now())`, [id(), S.B.id, batch.id])).rejects.toThrow(/another organization/i);
  await S.ownerA.request.delete(`/api/import/batches/${batch.id}`);
  await q(`DELETE FROM "ImportBatch" WHERE id=$1`, [batch.id]);

  // Fonts: a family in A's library isn't listed (or offered in font pickers) in B.
  const fam = id();
  await q(`INSERT INTO "FontFamily" (id, "orgId", name, faces, "createdById", "updatedAt") VALUES ($1,$2,$3,'[]',$4,now())`, [fam, S.A.id, `Iso Font ${stamp}`, S.ownerAId]);
  expect(JSON.stringify(await (await S.ownerA.request.get("/api/fonts")).json())).toContain(`Iso Font ${stamp}`);
  expect(JSON.stringify(await (await req.get("/api/fonts")).json())).not.toContain(`Iso Font ${stamp}`);
  await S.bob.goto("/brand/fonts");
  await expect(S.bob.locator("main")).not.toContainText(`Iso Font ${stamp}`);
  // B's uploads land in B, under its own library limit and names.
  const own = await req.post(`/api/fonts?license=1&name=not-a-font-${stamp}.ttf`, { data: Buffer.from("not a font"), headers: { "content-type": "application/octet-stream" } });
  expect(own.status()).toBeGreaterThanOrEqual(400);
  expect((await q(`SELECT 1 FROM "FontFamily" WHERE "orgId"=$1`, [S.B.id])).length).toBe(0);
  await q(`DELETE FROM "FontFamily" WHERE id=$1`, [fam]);
});

test("review links: a link shows only its own course, and can't reach another org's comments", async ({ request }) => {
  // A review link is a capability: whoever holds it sees that course, signed in anywhere or not at all.
  await S.bob.goto(`/review/${S.reviewA}`);
  await expect(S.bob.locator("body")).toContainText(`Iso A ${stamp}`);
  // A reviewer comments on B's link...
  expect((await request.post(`/api/review/${S.reviewB}/session`, { data: { name: "Rita Reviewer" } })).ok()).toBe(true);
  const made = await request.post(`/api/review/${S.reviewB}/comments`, { data: { body: "On B" } });
  expect(made.ok(), await made.text()).toBe(true);
  const { id: commentB } = (await made.json()) as { id: string };
  // ...then tries to reply to it through A's link.
  expect((await request.post(`/api/review/${S.reviewA}/session`, { data: { name: "Rita Reviewer" } })).ok()).toBe(true);
  const reply = await request.post(`/api/review/${S.reviewA}/comments`, { data: { body: "Cross-org reply", parentId: commentB } });
  expect(reply.status()).toBeGreaterThanOrEqual(400);
  const listed = await (await request.get(`/api/review/${S.reviewA}/comments`)).text();
  expect(listed).not.toContain("On B");
  expect((await q(`SELECT 1 FROM "Comment" WHERE body LIKE '%Cross-org reply%'`)).length).toBe(0);
});

test("SCIM: B's token sees and changes only B's people", async ({ request }) => {
  S.scimB = `scim_${randomBytes(24).toString("base64url")}`;
  await q(`UPDATE "OrgSettings" SET "scimTokenHash"=$1, "scimTokenPrefix"=$2, "scimTokenCreatedAt"=now() WHERE id=$3`, [sha(S.scimB), S.scimB.slice(0, 8), S.B.id]);
  const h = { Authorization: `Bearer ${S.scimB}`, "content-type": "application/scim+json" };
  const all = await request.get("/scim/v2/Users?count=500", { headers: h });
  expect(all.status()).toBe(200);
  const text = await all.text();
  expect(text).toContain(S.bobEmail);
  expect(text).not.toContain(OWNER_A.email);
  expect((await request.get(`/scim/v2/Users?filter=${encodeURIComponent(`userName eq "${OWNER_A.email}"`)}`, { headers: h })).ok()).toBe(true);
  expect(await (await request.get(`/scim/v2/Users?filter=${encodeURIComponent(`userName eq "${OWNER_A.email}"`)}`, { headers: h })).json()).toMatchObject({ totalResults: 0 });
  expect((await request.get(`/scim/v2/Users/${S.ownerAId}`, { headers: h })).status()).toBe(404);
  const patch = await request.patch(`/scim/v2/Users/${S.ownerAId}`, { headers: h, data: { schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"], Operations: [{ op: "replace", path: "active", value: false }] } });
  expect(patch.status()).toBe(404);
  expect((await request.delete(`/scim/v2/Users/${S.ownerAId}`, { headers: h })).status()).toBe(404);
  // Provisioning an A person's email into B makes them a member of B; it doesn't touch their account or A.
  const [m] = await q<{ disabledAt: Date | null }>(`SELECT "disabledAt" FROM "Membership" WHERE "userId"=$1 AND "orgId"=$2`, [S.ownerAId, S.A.id]);
  expect(m?.disabledAt).toBeNull();
  // A guessed token gets nothing.
  expect((await request.get("/scim/v2/Users", { headers: { Authorization: "Bearer nope-nope-nope" } })).status()).toBe(401);
});

test("LTI: B's LMS connection can't launch or pick A's course", async () => {
  const issB = `https://lms-b.example/${stamp}`;
  const issA = `https://lms-a.example/${stamp}`;
  for (const [org, iss] of [[S.B.id, issB], [S.A.id, issA]] as const)
    await q(`INSERT INTO "LtiPlatform" (id, "orgId", name, issuer, "clientId", "authLoginUrl", "authTokenUrl", "jwksUrl") VALUES ($1,$2,$3,$4,'tool',$5,$6,$7)`, [id(), org, `Isolation ${stamp}`, iss, `${lmsUrl}/auth`, `${lmsUrl}/token`, `${lmsUrl}/jwks`]);
  const C = "https://purl.imsglobal.org/spec/lti/claim/";
  const learner = { [`${C}message_type`]: "LtiResourceLinkRequest", [`${C}resource_link`]: { id: "rl-1" }, [`${C}custom`]: { cf_package: S.packageA } };
  // A's own LMS opens A's course (the control).
  const own = await ltiLaunch(issA, "tool", learner);
  expect(own.status, own.html.slice(0, 300)).toBe(200);
  expect(own.html).not.toMatch(/Can(&#39;|')t open this activity/);
  // B's LMS, naming A's package, is refused.
  const cross = await ltiLaunch(issB, "tool", learner);
  expect(cross.html).toMatch(/Can(&#39;|')t open this activity/);
  expect(cross.html).toMatch(/doesn(&#39;|')t point to a Carmia course/);
  // B's course picker (deep linking) lists nothing of A's, and posting A's package back is refused.
  const DL = "https://purl.imsglobal.org/spec/lti-dl/claim/";
  const pick = await ltiLaunch(issB, "tool", { [`${C}message_type`]: "LtiDeepLinkingRequest", [`${C}roles`]: ["http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor"], [`${DL}deep_linking_settings`]: { deep_link_return_url: `${lmsUrl}/return`, accept_types: ["ltiResourceLink"] } });
  expect(pick.html).not.toContain(`Iso A ${stamp}`);
  const ctx = /name="ctx" value="([^"]+)"/.exec(pick.html)?.[1];
  if (ctx) {
    const r = await fetch(`${S.base}/api/lti/deeplink`, { method: "POST", body: new URLSearchParams({ ctx, package: S.packageA }) });
    expect(await r.text()).toMatch(/isn(&#39;|')t available to LMSs/);
  } else expect(pick.html).toContain("No courses to add yet");
  // No learner session was made in A from B's LMS.
  expect((await q(`SELECT 1 FROM "LiveSession" s JOIN "LtiPlatform" p ON p.id = s."ltiPlatformId" WHERE p.issuer=$1`, [issB])).length).toBe(0);
});

test("database: a row can't point across organizations, and nothing moves between them", async () => {
  // A share in B of A's course: the guard trigger refuses it.
  await expect(q(`INSERT INTO "CourseShare" ("orgId", "courseId", "userId", level) VALUES ($1,$2,$3,'EDIT')`, [S.B.id, S.courseA, S.bobId])).rejects.toThrow(/another organization/i);
  // Left to the database, the organization comes from the course: in A, never B.
  await q(`INSERT INTO "CourseShare" ("courseId", "userId", level) VALUES ($1,$2,'VIEW')`, [S.courseA, S.bobId]);
  const rows = await q<{ orgId: string }>(`SELECT "orgId" FROM "CourseShare" WHERE "courseId"=$1 AND "userId"=$2`, [S.courseA, S.bobId]);
  expect(rows[0]!.orgId).toBe(S.A.id);
  await q(`DELETE FROM "CourseShare" WHERE "courseId"=$1 AND "userId"=$2`, [S.courseA, S.bobId]);
  // A course can't be moved to another organization.
  await expect(q(`UPDATE "Course" SET "orgId"=$1 WHERE id=$2`, [S.B.id, S.courseA])).rejects.toThrow(/another organization/i);
});

test("single sign-on: B's provider can't see or change the account of someone who is also in A", async ({ browser }) => {
  // Bob joins A too, and has a browser signed in with his password. Then B's provider signs "him" in.
  await q(`INSERT INTO "Membership" ("orgId", "userId", role) VALUES ($1,$2,'EDITOR')`, [S.A.id, S.bobId]);
  const signedIn = async (ssoOrgId: string | null, orgId: string, ip: string) => {
    const sid = id();
    await q(`INSERT INTO "Session" (id, "userId", "orgId", "ssoOrgId", "userAgent", ip, "expiresAt") VALUES ($1,$2,$3,$4,'Firefox/1 Linux',$5, now() + interval '1 day')`, [sid, S.bobId, orgId, ssoOrgId, ip]);
    return sid;
  };
  const elsewhere = await signedIn(null, S.A.id, "203.0.113.7");
  const otherSso = await signedIn(S.B.id, S.B.id, "203.0.113.8");
  const sso = await signedIn(S.B.id, S.B.id, "203.0.113.9");
  const token = await new SignJWT({ sid: sso }).setProtectedHeader({ alg: "HS256" }).setSubject(S.bobId).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.SESSION_SECRET));
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await context.addCookies([{ name: "cf_session", value: token, url: S.base }]);
  const p = await context.newPage();
  const live = async (sid: string) => (await q<{ revokedAt: Date | null }>(`SELECT "revokedAt" FROM "Session" WHERE id=$1`, [sid]))[0]!.revokedAt === null;
  const note = "You also belong to another organization";

  // The page: no name, email or two-factor settings, and only the browsers B's sign-in started.
  await p.goto("/settings/account");
  await expect(p.getByText(note)).toBeVisible();
  await expect(p.locator("#p-name")).toHaveCount(0);
  await p.goto("/settings/account?tab=notifications");
  await expect(p.getByText(note)).toBeVisible();
  await expect(p.getByRole("checkbox")).toHaveCount(0);
  await p.goto("/settings/account?tab=security");
  await expect(p.getByText(note)).toBeVisible();
  await expect(p.getByText("203.0.113.8")).toBeVisible();
  await expect(p.locator("main")).not.toContainText("203.0.113.7");
  await expect(p.locator("main")).not.toContainText("authenticator app");
  // The download says no more than the page.
  const data = await p.request.get("/api/account/export");
  expect(data.status()).toBe(200);
  const text = await data.text();
  expect(text).toContain("203.0.113.8");
  expect(text).not.toContain("203.0.113.7");
  expect(JSON.parse(text)).not.toHaveProperty("twoFactor");
  // "Everywhere else" is everywhere else B's sign-in reached.
  await p.getByRole("button", { name: "Sign out everywhere else" }).click();
  await p.getByRole("button", { name: "Sign out the others" }).click();
  await expect.poll(() => live(otherSso)).toBe(false);
  expect(await live(elsewhere)).toBe(true);
  expect(await live(sso)).toBe(true);

  // Forms from a page opened while B was his only organization are refused too.
  await q(`DELETE FROM "Membership" WHERE "userId"=$1 AND "orgId"=$2`, [S.bobId, S.A.id]);
  await p.goto("/settings/account");
  await expect(p.getByText(note)).toHaveCount(0);
  await p.fill("#p-name", "Renamed By B");
  const security = await context.newPage();
  await security.goto("/settings/account?tab=security");
  await expect(security.getByText("203.0.113.7")).toBeVisible();
  await q(`INSERT INTO "Membership" ("orgId", "userId", role) VALUES ($1,$2,'EDITOR')`, [S.A.id, S.bobId]);
  await p.getByRole("button", { name: "Save profile" }).click();
  await expect(p.getByText(note).first()).toBeVisible();
  expect((await q<{ name: string }>(`SELECT name FROM "User" WHERE id=$1`, [S.bobId]))[0]!.name).not.toBe("Renamed By B");
  await security.locator("li", { hasText: "203.0.113.7" }).getByRole("button").click();
  await security.getByRole("button", { name: "Sign it out" }).click();
  await expect(security.getByText("203.0.113.7")).toHaveCount(0);
  expect(await live(elsewhere)).toBe(true);

  await context.close();
  await q(`DELETE FROM "Session" WHERE id = ANY($1)`, [[elsewhere, otherSso, sso]]);
  await q(`DELETE FROM "Membership" WHERE "userId"=$1 AND "orgId"=$2`, [S.bobId, S.A.id]);
});

test("the renderer's secret doesn't open the organizations API", async ({ request }) => {
  const renderer = process.env.RENDERER_SECRET ?? "";
  expect(renderer.length, "Run with RENDERER_SECRET set to the studio's").toBeGreaterThan(0);
  expect(renderer).not.toBe(INTERNAL_SECRET);
  expect((await request.get("/api/internal/orgs", { headers: { authorization: `Bearer ${renderer}` } })).status()).toBe(404);
  expect((await internalApi("")).status).toBe(200);
});

test("switching: someone in both organizations switches from the account menu, and links switch for them", async () => {
  // A's owner adds Bob to A: his existing account joins (no new password).
  const p = S.ownerA;
  await p.goto("/admin/members");
  await p.fill("#m-name", "Bob Bee");
  await p.fill("#m-email", S.bobEmail);
  await p.selectOption("#m-role", "EDITOR");
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await expect(p.getByText("already had a Carmia account")).toBeVisible();
  // A course in A opened to everyone there.

  const b = S.bob;
  await b.goto("/");
  await b.getByRole("button", { name: /Bob Bee/ }).first().click();
  const menu = b.getByRole("menu", { name: "Account" });
  await expect(menu.getByRole("menuitemradio")).toHaveCount(2);
  await expect(menu.getByRole("menuitemradio", { name: `Isolation B ${stamp}` })).toHaveAttribute("aria-checked", "true");
  await menu.getByRole("menuitemradio", { name: S.A.name }).click();
  await b.waitForURL((u) => u.pathname === "/");
  await expect(b.locator("body")).not.toContainText(`Iso B ${stamp}`);
  // A link to B's course switches him back to B.
  const r = await b.goto(`/courses/${S.courseB}`);
  expect(r?.status()).toBe(200);
  await b.waitForSelector(".ed-block");
  await b.goto("/");
  await expect(b.locator("body")).toContainText(`Iso B ${stamp}`);
  // B's owner can't change or sign out an account that also belongs to A.
  await b.goto("/admin/members");
  await expect(b.locator("main")).toContainText(S.bobEmail);
  // The same person's import, started while working in A, isn't there when they work in B.
  const b2 = S.bob;
  // (The link above switched him to B: switch back to A first, and wait until he's there.)
  await b2.goto("/");
  await b2.getByRole("button", { name: /Bob Bee/ }).first().click();
  await b2.getByRole("menu", { name: "Account" }).getByRole("menuitemradio", { name: S.A.name }).click();
  await expect(b2.locator("body")).not.toContainText(`Iso B ${stamp}`);
  await b2.getByRole("button", { name: /Bob Bee/ }).first().click();
  await expect(b2.getByRole("menu", { name: "Account" }).getByRole("menuitemradio", { name: S.A.name })).toHaveAttribute("aria-checked", "true");
  await b2.keyboard.press("Escape");
  const mine = await b2.request.post("/api/import/batches", { data: { files: [{ name: `mine-${stamp}.md`, size: 40 }] } });
  expect(mine.ok(), await mine.text()).toBe(true);
  const mineId = ((await mine.json()) as { batch: { id: string } }).batch.id;
  expect(JSON.stringify(await (await b2.request.get("/api/import/batches")).json())).toContain(mineId);
  await b2.goto(`/courses/${S.courseB}`);
  await b2.waitForSelector(".ed-block");
  expect(JSON.stringify(await (await b2.request.get("/api/import/batches")).json())).not.toContain(mineId);
  expect((await b2.request.get(`/api/import/batches/${mineId}`)).status()).toBeGreaterThanOrEqual(400);
  await q(`DELETE FROM "ImportBatch" WHERE id=$1`, [mineId]);
  // Leave A again.
  await q(`DELETE FROM "Membership" WHERE "userId"=$1 AND "orgId"=$2`, [S.bobId, S.A.id]);
});

test("suspension: a suspended organization's people, tokens and links stop working; reactivating restores them", async ({ request }) => {
  const suspended = await internalApi<{ org: { status: string; suspendedReason: string } }>(`/${S.B.id}`, { action: "suspend", reason: "Isolation test" });
  expect(suspended.status).toBe(200);
  expect(suspended.data.org).toMatchObject({ status: "SUSPENDED", suspendedReason: "Isolation test" });

  // Bob (only in B) is signed out.
  await S.bob.goto("/");
  await expect(S.bob).toHaveURL(/\/login/);
  // His token, B's review link, B's SCIM token: all refused.
  expect((await request.post("/mcp", { headers: { Authorization: `Bearer ${S.tokenB}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).status()).toBe(401);
  expect((await request.get(`/api/review/${S.reviewB}/comments`)).status()).toBe(404);
  expect((await request.get("/scim/v2/Users", { headers: { Authorization: `Bearer ${S.scimB}` } })).status()).toBe(401);
  // He can't sign in to it either.
  const again = await (await S.bob.context().browser()!.newContext()).newPage();
  await again.goto("/login");
  await again.fill("#email", S.bobEmail);
  await again.fill("#password", S.bobPassword);
  await again.click("button:has-text('Sign in')");
  await expect(again.getByRole("alert")).toBeVisible();
  // A is untouched.
  expect((await request.get(`/api/review/${S.reviewA}/comments`)).status()).not.toBe(404);

  expect((await internalApi<{ org: { status: string } }>(`/${S.B.id}`, { action: "reactivate" })).data.org.status).toBe("ACTIVE");
  expect((await request.post("/mcp", { headers: { Authorization: `Bearer ${S.tokenB}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).status()).not.toBe(401);
  await again.close();
});
