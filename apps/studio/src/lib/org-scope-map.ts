import type { Prisma } from "@/generated/prisma/client";

/**
 * How each model is scoped to an organization (docs/research/hosted-orgs-plan.md §2). Every model must be
 * listed: TypeScript enforces it here, and org-scope-map.test.ts checks it against schema.prisma.
 *
 * - "org":     has orgId; every query gets orgId = the active organization, every create sets it.
 * - "org-id":  the row's id *is* the organization id (OrgSettings).
 * - "members": User: in an organization context only members of that organization are visible.
 * - "global":  install-level; never filtered. Only reached through explicit code paths (sign-in, token
 *              lookups, the internal organizations API): each entry says why it's global.
 */
type Scope = "org" | "org-id" | "members" | "global";

export const ORG_SCOPE: Record<Prisma.ModelName, Scope> = {
  Organization: "global", // the organizations themselves (the internal organizations API, the switcher)
  Membership: "org",
  User: "members",
  Folder: "org",
  FolderMember: "org",
  CourseShare: "org",
  Shortcut: "org",
  Course: "org",
  Asset: "org",
  ImageFolder: "org",
  ApiToken: "org",
  OAuthClient: "global", // MCP hosts register themselves (RFC 7591) before anyone signs in; tokens carry the org
  OAuthCode: "org",
  BrandKit: "org",
  ReviewLink: "org",
  LivePackage: "org",
  SurveyResponse: "org",
  AnswerEvent: "org",
  LiveSession: "org",
  ReviewRequest: "org",
  ReviewVersion: "org",
  Comment: "org",
  BlockTemplate: "org",
  LibraryBank: "org",
  Session: "global", // a signed-in browser (one person, any of their organizations)
  AuditEvent: "org",
  OrgSettings: "org-id",
  CourseImageUpdate: "org",
  Notification: "org",
  CourseSnapshot: "org",
  AssistantChange: "org",
  SourceFile: "org",
  PasswordReset: "global", // one account, one password
  TotpFactor: "global", // one account, one second step, whichever organization it works in
  RecoveryCode: "global",
  SignInChallenge: "global", // before there's a session, so before there's an organization
  CodeAttempt: "global",
  Passkey: "global",
  PasskeyChallenge: "global",
  FileReview: "org",
  FileReviewVersion: "org",
  FileComment: "org",
  DeckPresentation: "org",
  CheckpointAnswer: "org",
  LtiPlatform: "org",
  LtiKey: "global", // the install's one LTI signing key (its public half is the JWKS every LMS fetches)
  LtiState: "global", // a 10-minute OIDC login state; holds the platform id, which carries the org
  LtiRegistration: "org",
  ScimGroup: "org",
  ReviewCompletion: "org",
  ImportBatch: "org",
  ImportJob: "org",
  FontFamily: "org",
  WebCaptureCollection: "org",
  AppConnection: "org",
  TranslationGlossary: "org",
  WebCapture: "org",
  WebCaptureVersion: "org",
  WebCaptureAsset: "org",
  ServerRecaptureRun: "org",
};

/**
 * Captures in the trash are left out of every query (and so of every change), wherever it's written, unless the query
 * says something about `deletedAt` itself. A screen is also gone while its collection is.
 */
const TRASH: Partial<Record<Prisma.ModelName, Record<string, unknown>>> = {
  WebCaptureCollection: { deletedAt: null },
  WebCapture: { deletedAt: null, collection: { deletedAt: null } },
  WebCaptureVersion: { capture: { deletedAt: null, collection: { deletedAt: null } } },
};
function withoutTrash(model: string, where: Record<string, unknown>): Record<string, unknown> {
  const kept = TRASH[model as Prisma.ModelName];
  return !kept || "deletedAt" in where ? where : { ...where, AND: [...toArray(where.AND), kept] };
}

const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
const WHERE_WRITES = new Set(["update", "updateMany", "updateManyAndReturn", "delete", "deleteMany"]);
const CREATES = new Set(["create", "createMany", "createManyAndReturn"]);

type Args = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown; create?: Record<string, unknown> };

const toArray = (v: unknown) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** Add an organization filter to a where clause (unique or not). The active org always wins over a given orgId. */
function scopeWhere(scope: Scope, where: Record<string, unknown> | undefined, orgId: string): Record<string, unknown> {
  const w = where ?? {};
  if (scope === "org") return { ...w, orgId };
  if (scope === "org-id") return { ...w, id: orgId };
  // members: keep the caller's own AND clauses.
  return { ...w, AND: [...toArray(w.AND), { memberships: { some: { orgId } } }] };
}

function stamp(scope: Scope, data: unknown, orgId: string): unknown {
  const key = scope === "org-id" ? "id" : "orgId";
  if (Array.isArray(data)) return data.map((d) => ({ ...(d as object), [key]: orgId }));
  return { ...(data as object), [key]: orgId };
}

/**
 * Rewrite one Prisma operation's arguments so it can only see or touch the given organization's rows.
 * Pure (unit-tested); lib/db.ts applies it to every query through a client extension.
 */
export function scopeArgs(model: string, operation: string, args: Args | undefined, orgId: string): Args | undefined {
  const scope = ORG_SCOPE[model as Prisma.ModelName];
  if (!scope) throw new Error(`Model ${model} isn't classified in ORG_SCOPE (lib/org-scope-map.ts).`);
  if (scope === "global") return args;
  const a: Args = { ...(args ?? {}) };
  if (READS.has(operation) || WHERE_WRITES.has(operation)) {
    a.where = withoutTrash(model, scopeWhere(scope, a.where, orgId));
    // An update can't move a row to another organization.
    if (WHERE_WRITES.has(operation) && scope !== "members" && a.data && typeof a.data === "object") a.data = withoutOrg(scope, a.data as Record<string, unknown>);
    return a;
  }
  if (CREATES.has(operation)) {
    if (scope === "members") return a; // a new account belongs to no organization until a membership is made
    a.data = stamp(scope, a.data, orgId);
    return a;
  }
  if (operation === "upsert") {
    a.where = scopeWhere(scope, a.where, orgId);
    if (scope !== "members") {
      a.create = stamp(scope, a.create, orgId) as Record<string, unknown>;
      if (a.update && typeof a.update === "object") a.update = withoutOrg(scope, a.update as Record<string, unknown>);
    }
    return a;
  }
  throw new Error(`Operation ${operation} on ${model} isn't supported by the organization scope.`);
}

function withoutOrg(scope: Scope, data: Record<string, unknown>) {
  const key = scope === "org-id" ? "id" : "orgId";
  if (!(key in data) && !("org" in data)) return data;
  const { [key]: _drop, org: _org, ...rest } = data;
  void _drop;
  void _org;
  return rest;
}
