import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { deleteExpired } from "../src/lib/expired";

/** The hourly sweep of expired tokens, codes and links (lib/expired.ts), against the real tables. Needs DATABASE_URL. */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const q = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
const $executeRaw = (async (sql: TemplateStringsArray, ...args: unknown[]) => (await db.query(sql.reduce((a, s, i) => `${a}$${i}${s}`), args)).rowCount ?? 0) as Parameters<typeof deleteExpired>[0]["$executeRaw"];

test("deletes what expired a while ago, and nothing that still means something", async () => {
  await db.connect();
  // In a transaction that's never kept: the rest of the database is left as it was.
  await db.query("BEGIN");
  try {
    const x = randomBytes(6).toString("hex");
    const [{ userId, orgId }] = (await q(`SELECT "userId", "orgId" FROM "Membership" LIMIT 1`)) as [{ userId: string; orgId: string }];
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
    for (const c of ["busy", "idle"]) await q(`INSERT INTO "OAuthClient" (id, name, "redirectUris", "createdAt") VALUES ($1, $1, '{}', $2)`, [`${c}-${x}`, ago(200)]);
    const token = (id: string, kind: string, client: string | null, created: number, expires: number | null) =>
      q(`INSERT INTO "ApiToken" (id, "orgId", name, "tokenHash", prefix, kind, "userId", "clientId", "createdAt", "expiresAt") VALUES ($1, $2, $1, $1, 'cf_', $3::"TokenKind", $4, $5, $6, $7)`, [`${id}-${x}`, orgId, kind, userId, client && `${client}-${x}`, ago(created), expires === null ? null : ago(expires)]);
    // An app in use: old pairs, and the pair it renews with (its access token ran out ten days ago).
    await token("busy-old", "OAUTH", "busy", 40, 40);
    await token("busy-old-refresh", "REFRESH", "busy", 40, 10);
    await token("busy-new", "OAUTH", "busy", 10, 10);
    await token("busy-new-refresh", "REFRESH", "busy", 10, -20);
    // One nobody has used for months: still listed, and still known when it comes back.
    await token("idle-old", "OAUTH", "idle", 151, 151);
    await token("idle-last", "OAUTH", "idle", 150, 150);
    await token("idle-refresh", "REFRESH", "idle", 150, 120);
    await token("personal", "PERSONAL", null, 300, null);
    const code = (id: string, expires: number) => q(`INSERT INTO "OAuthCode" ("codeHash", "orgId", "clientId", "userId", "redirectUri", "codeChallenge", "expiresAt") VALUES ($1, $2, $3, $4, 'x', 'x', $5)`, [`${id}-${x}`, orgId, `busy-${x}`, userId, ago(expires)]);
    await code("old", 2);
    await code("now", -0.001);
    const reset = (id: string, expires: number) => q(`INSERT INTO "PasswordReset" (id, "userId", "tokenHash", "expiresAt") VALUES ($1, $2, $1, $3)`, [`${id}-${x}`, userId, ago(expires)]);
    await reset("old", 31);
    await reset("lately", 5);
    await reset("now", -1);
    const lms = (id: string, expires: number) => q(`INSERT INTO "LtiRegistration" ("tokenHash", "orgId", "createdById", "expiresAt") VALUES ($1, $2, $3, $4)`, [`${id}-${x}`, orgId, userId, ago(expires)]);
    await lms("old", 31);
    await lms("now", -1);

    await deleteExpired({ $executeRaw });

    const left = async (table: string, key: string) => (await q(`SELECT "${key}" AS k FROM "${table}" WHERE "${key}" LIKE $1 ORDER BY 1`, [`%-${x}`])).map((r) => r.k.replace(`-${x}`, ""));
    expect(await left("ApiToken", "id")).toEqual(["busy-new", "busy-new-refresh", "idle-last", "personal"]);
    expect(await left("OAuthCode", "codeHash")).toEqual(["now"]);
    expect(await left("PasswordReset", "id")).toEqual(["lately", "now"]);
    expect(await left("LtiRegistration", "tokenHash")).toEqual(["now"]);
    // A second run has nothing left to do here.
    await deleteExpired({ $executeRaw });
    expect(await left("ApiToken", "id")).toHaveLength(4);
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
