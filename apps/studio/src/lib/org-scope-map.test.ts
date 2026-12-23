import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ORG_SCOPE, scopeArgs } from "./org-scope-map";

const root = join(__dirname, "..", "..");
const schema = readFileSync(join(root, "prisma", "schema.prisma"), "utf8");
const models = new Map([...schema.matchAll(/^model (\w+) \{\n([\s\S]*?)\n\}/gm)].map((m) => [m[1]!, m[2]!]));
const migrations = readdirSync(join(root, "prisma", "migrations"))
  .filter((d) => statSync(join(root, "prisma", "migrations", d)).isDirectory())
  .map((d) => readFileSync(join(root, "prisma", "migrations", d, "migration.sql"), "utf8"))
  .join("\n");

describe("organization scoping map", () => {
  it("classifies every Prisma model (a new model can't ship unscoped)", () => {
    const unclassified = [...models.keys()].filter((m) => !(m in ORG_SCOPE));
    expect(unclassified, `Add these models to ORG_SCOPE in lib/org-scope-map.ts: ${unclassified.join(", ")}`).toEqual([]);
    const stale = Object.keys(ORG_SCOPE).filter((m) => !models.has(m));
    expect(stale).toEqual([]);
  });

  it("gives every per-organization model an orgId column tied to Organization", () => {
    for (const [name, scope] of Object.entries(ORG_SCOPE)) {
      if (scope !== "org") continue;
      const body = models.get(name)!;
      expect(body, `${name} needs orgId`).toMatch(/^\s+orgId\s+String\b/m);
      expect(body, `${name}.org must reference Organization`).toMatch(/^\s+org\s+Organization\s+@relation\(fields: \[orgId\], references: \[id\]/m);
    }
  });

  it("guards every per-organization table with the database trigger", () => {
    for (const [name, scope] of Object.entries(ORG_SCOPE)) {
      if (scope !== "org" || name === "Membership") continue; // memberships always name their organization explicitly
      expect(migrations, `${name} needs the carmia_org_guard trigger (see the hosted_orgs migration)`).toContain(`CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId"`);
      expect(migrations).toMatch(new RegExp(`CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF [^\\n]* ON "${name}"`));
    }
  });

  it("only lets the install-level files use the unscoped client", () => {
    // Adding a file here needs a reason: rootPrisma sees every organization.
    const allowed = new Set([
      "src/lib/db.ts", // defines it
      "src/lib/auth.ts", // sessions, memberships, the active organization
      "src/lib/org.ts", // organization settings by id
      "src/lib/members.ts", // memberships across organizations (one account, many organizations)
      "src/lib/orgs.ts", // the internal organizations API: create, list, suspend organizations
      "src/lib/org-links.ts", // public links: find the organization a token belongs to
      "src/lib/audit.ts", // events before anyone is in an organization
      "src/lib/password-reset.ts", // one account, one password
      "src/lib/passkeys.ts", // as two-factor.ts
      "src/lib/two-factor.ts", // one account, one second step, and before anyone is in an organization
      "src/lib/tokens.ts", // a bearer token names its organization
      "src/lib/sso.ts", // an organization's provider, found by its sign-in name
      "src/lib/scim.ts", // a SCIM token names its organization
      "src/lib/lti.ts", // an LMS (issuer + client id) names its organization
      "src/lib/server-recapture-runs.ts", // who a scheduled run acts as, by organization
      "src/lib/scheduler.ts", // background work loops over organizations
      "src/lib/import-queue.ts", // one import queue for the install; each job runs in its own organization
      "src/app/actions.ts", // sign-in and first-run setup
      "src/app/login/page.tsx", // before sign-in
      "src/app/auth/sso/callback/route.ts", // before sign-in
      "src/app/oauth/authorize/actions.ts", // OAuth clients are install-level
      "src/app/oauth/authorize/page.tsx",
      "src/app/oauth/token/route.ts", // codes and refresh tokens name their organization
      "src/app/admin/ai/page.tsx", // gateway clients (install-level rows, filtered by organization)
      "src/app/admin/sso-actions.ts",
      "src/app/admin/members/page.tsx", // session counts (sessions are install-level, filtered by organization)
      "src/app/admin/page.tsx",
      "src/app/api/account/export/route.ts", // your own sessions
      "src/app/setup/page.tsx", // first run
      "src/app/settings/account/actions.ts", // emails are unique across the install
      "src/lib/backup-watch.ts", // one backup job for the install
      "src/lib/connection-fetch.ts", // counts organizations
    ]);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) {
          if (f !== "generated") walk(p);
        } else if (/\.tsx?$/.test(f) && !f.endsWith(".test.ts")) files.push(p);
      }
    };
    walk(join(root, "src"));
    const using = files.filter((f) => /\brootPrisma\b/.test(readFileSync(f, "utf8"))).map((f) => relative(root, f));
    expect(using.filter((f) => !allowed.has(f))).toEqual([]);
  });
});

describe("scopeArgs", () => {
  const A = "org_a";
  it("filters reads and writes of per-organization models, and the active org wins", () => {
    expect(scopeArgs("Course", "findMany", undefined, A)).toEqual({ where: { orgId: A } });
    expect(scopeArgs("Course", "findUnique", { where: { id: "c1" } }, A)).toEqual({ where: { id: "c1", orgId: A } });
    expect(scopeArgs("Course", "findFirst", { where: { id: "c1", orgId: "org_b" } }, A)).toEqual({ where: { id: "c1", orgId: A } });
    expect(scopeArgs("Course", "count", { where: { deletedAt: null } }, A)).toEqual({ where: { deletedAt: null, orgId: A } });
    expect(scopeArgs("Course", "deleteMany", { where: { ownerId: "u" } }, A)).toEqual({ where: { ownerId: "u", orgId: A } });
    expect(scopeArgs("Course", "groupBy", { by: ["ownerId"] }, A)).toEqual({ by: ["ownerId"], where: { orgId: A } });
  });

  it("stamps creates, and an update can't move a row to another organization", () => {
    expect(scopeArgs("Course", "create", { data: { title: "x", orgId: "org_b" } }, A)).toEqual({ data: { title: "x", orgId: A } });
    expect(scopeArgs("Comment", "createMany", { data: [{ body: "a" }, { body: "b" }] }, A)).toEqual({ data: [{ body: "a", orgId: A }, { body: "b", orgId: A }] });
    expect(scopeArgs("Course", "update", { where: { id: "c" }, data: { title: "y", orgId: "org_b" } }, A)).toEqual({ where: { id: "c", orgId: A }, data: { title: "y" } });
    expect(scopeArgs("LtiPlatform", "upsert", { where: { id: "p" }, create: { name: "n" }, update: { name: "m", orgId: "org_b" } }, A)).toEqual({ where: { id: "p", orgId: A }, create: { name: "n", orgId: A }, update: { name: "m" } });
  });

  it("keys organization settings by the organization id", () => {
    expect(scopeArgs("OrgSettings", "findUnique", { where: { id: "org" } }, A)).toEqual({ where: { id: A } });
    expect(scopeArgs("OrgSettings", "upsert", { where: { id: "org" }, create: { id: "org" }, update: {} }, A)).toEqual({ where: { id: A }, create: { id: A }, update: {} });
  });

  it("shows only members of the active organization", () => {
    expect(scopeArgs("User", "findMany", { where: { email: "a@b.c" } }, A)).toEqual({ where: { email: "a@b.c", AND: [{ memberships: { some: { orgId: A } } }] } });
    expect(scopeArgs("User", "findUnique", { where: { id: "u", AND: { name: "x" } } }, A)).toEqual({ where: { id: "u", AND: [{ name: "x" }, { memberships: { some: { orgId: A } } }] } });
    // A new account belongs to nobody until a membership is made.
    expect(scopeArgs("User", "create", { data: { email: "a@b.c" } }, A)).toEqual({ data: { email: "a@b.c" } });
  });

  it("leaves install-level models alone, and refuses unknown models", () => {
    const args = { where: { id: "s" } };
    expect(scopeArgs("Session", "findUnique", args, A)).toBe(args);
    expect(() => scopeArgs("Mystery", "findMany", {}, A)).toThrow(/ORG_SCOPE/);
  });
});

describe("captures in the trash", () => {
  const where = (model: string, op: string, w: Record<string, unknown> = {}) => scopeArgs(model, op, { where: w }, "o")!.where;
  it("are left out of every read and change that doesn't ask for them", () => {
    for (const op of ["findMany", "findUnique", "count", "update", "updateMany", "delete"]) {
      expect(where("WebCaptureCollection", op, { id: "x" })).toEqual({ id: "x", orgId: "o", AND: [{ deletedAt: null }] });
      expect(where("WebCapture", op, { id: "x" })).toEqual({ id: "x", orgId: "o", AND: [{ deletedAt: null, collection: { deletedAt: null } }] });
    }
    expect(where("WebCaptureVersion", "findMany")).toEqual({ orgId: "o", AND: [{ capture: { deletedAt: null, collection: { deletedAt: null } } }] });
  });
  it("can be asked for, and the caller's own conditions stay", () => {
    expect(where("WebCapture", "findMany", { deletedAt: { not: null } })).toEqual({ deletedAt: { not: null }, orgId: "o" });
    expect(where("WebCapture", "findMany", { AND: [{ kind: "web" }], collection: { name: "a" } })).toMatchObject({ collection: { name: "a" }, AND: [{ kind: "web" }, { deletedAt: null }] });
    expect(where("Course", "findMany")).toEqual({ orgId: "o" });
  });
  it("are left out of lists read through another table, which the filter above can't reach", () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => (f === "generated" ? [] : statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [join(d, f)] : []));
    const loose = files(join(root, "src")).flatMap((f) => {
      const src = readFileSync(f, "utf8");
      if (!/prisma/.test(src)) return [];
      return [...src.matchAll(/\b(captures|collections): (?:true|\{\s*(?!\s*where: \{ deletedAt)(?:where|select|orderBy|take|include)\b[^\n]*)/g)].map((m) => `${relative(root, f)}: ${m[0].slice(0, 80)}`);
    });
    expect(loose, "Add `where: { deletedAt: null }` to these").toEqual([]);
  });
});
