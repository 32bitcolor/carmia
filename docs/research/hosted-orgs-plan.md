# Hosted organizations: many orgs on web.carmia.io, one org on a self-hosted install

Status: design, implemented on branch `hosted-orgs` (see "What's built" at the end).

## The goal

The owner, in his words: "Carmia's multi-tenant structure exists solely under web.carmia.io. We won't be
generating subdomain names for Carmia orgs that live on web.carmia.io. Self-hosted Carmias can set up their own
domains, of course."

Today hosted sign-up starts a **separate install per org** at `<slug>.<TENANT_DOMAIN>` (`lib/tenants.ts`,
`deploy/tenants/agent.py`, `compose.yml`, `courseforge-tenants.service`), and every install is single-organization
(`User.role`, one `OrgSettings` row with id `"org"`).

After this change:

- **One install hosts many organizations.** Every organization's data is isolated from every other's.
- **No per-org hostnames and no org slug in URLs.** Everything lives at `https://web.carmia.io/...`.
- **A self-hosted install is one organization with zero extra setup.** Its existing data moves into a default
  organization automatically when the migration runs.
- **Sign-up stays off by default** (`ORG_SIGNUP=1` turns the request form on; an install operator approves each
  request).

## 1. Data model

### New models

```prisma
enum OrgStatus { ACTIVE  SUSPENDED }

model Organization {
  id          String    @id @default(cuid())   // the migration's default org is "default"
  name        String
  slug        String    @unique                // sign-in name for SSO ("acme"), never a hostname or path prefix
  status      OrgStatus @default(ACTIVE)
  suspendedAt DateTime?
  suspendedReason String?
  createdAt   DateTime  @default(now())
}

model Membership {                             // a person's place in one organization
  orgId          String
  userId         String
  role           Role      @default(EDITOR)    // per-org role (was User.role)
  disabledAt     DateTime?                     // suspended in this org (was User.disabledAt)
  ssoSubject     String?                       // this org's IdP "sub" (was User.ssoSubject, globally unique)
  scimExternalId String?                       // this org's SCIM externalId (was on User)
  scimManaged    Boolean   @default(false)
  createdAt      DateTime  @default(now())
  @@id([orgId, userId])
  @@unique([orgId, ssoSubject])
}
```

`User` gains `operator Boolean` (install-level super-admin) and loses `role`, `disabledAt`, `ssoSubject`,
`scimExternalId`, `scimManaged` (all moved to `Membership`). `Session` gains `orgId` (the browser's active
organization) and `ssoOrgId` (set when the session was started by an organization's single sign-on: see §5).

`OrgSettings` stays one row per organization; its `id` *is* the organization id (the old `"org"` row becomes
`"default"`). Its `name` stays the display name (the org switcher and super-admin list read it).

### Per-org vs per-user vs global

| Kind | Models | How it's scoped |
| --- | --- | --- |
| **Per-org** (`orgId` column, filtered automatically) | Course, CourseShare, Folder, FolderMember, Shortcut, Asset, ImageFolder, BrandKit, BlockTemplate, LibraryBank, ReviewLink, ReviewVersion, ReviewRequest, ReviewCompletion, Comment, LivePackage, LiveSession, SurveyResponse, AnswerEvent, CourseSnapshot, SourceFile, FileReview, FileReviewVersion, FileComment, DeckPresentation, CheckpointAnswer, CaptureProfile, CaptureRecipe, CaptureVersion, CaptureRun, CourseImageUpdate, Notification, AuditEvent, LtiPlatform, LtiRegistration, ScimGroup, ApiToken, OAuthCode, Membership | `orgId = <active org>` on every read and write; `orgId` injected on create |
| **Per-org, keyed by id** | OrgSettings | `id = <active org>` |
| **Per-user, global identity** | User | In an org context, only *members* of the active org are visible: `memberships some { orgId }` is added to every read/update/delete. Creating a user never needs an org (a membership is created alongside). |
| **Global / install-level** | Organization, Session, PasswordReset, OAuthClient, LtiKey, LtiState, TenantRequest (now "org requests") | never filtered; only reached through explicit code paths (sign-in, token lookup, super-admin) |

Per-user preferences (`User.preferences`), the password and the email address are global: one person, one
account, one password, many organizations. Notifications are per (user, org) so the bell only shows the active
organization's. API tokens are per (user, org): a token acts in exactly one organization.

`OAuthClient` stays global: MCP hosts register themselves dynamically (RFC 7591) without signing in, so there's no
org to attach them to. Tokens and codes issued to them carry the org. (Owner-created confidential clients are listed
on the AI page by the tokens they hold in this org.)

## 2. How every query is scoped: one central mechanism

`lib/db.ts` exports two clients:

- **`prisma`**: the base client wrapped in a **Prisma client extension** (`lib/org-scope.ts`). Every operation on
  every model goes through `$allOperations`, which looks the model up in the **scoping map**
  (`ORG_SCOPE` in `lib/org-scope-map.ts`) and:
  - *org* models: adds `orgId: <active org>` to `where` (find*, count, aggregate, groupBy, update*, delete*,
    upsert) and sets `orgId` on `data` (create, createMany, createManyAndReturn, upsert's create);
  - *user* (the User model): adds `memberships: { some: { orgId } }` to `where` of reads, updates and deletes;
  - *global* models: passes through untouched.
- **`rootPrisma`**: the unscoped base client, for the handful of install-level paths that must look across
  orgs: sign-in, session and token lookup, public-token resolution (review/share/live/join/file-review links,
  LTI, SCIM, OAuth), the super-admin pages and the scheduler's org loop. It's grep-able, and a lint test lists
  every file allowed to import it.

**Where the active org comes from** (`lib/org-context.ts`):

1. An explicit context: `withOrg(orgId, fn)` runs `fn` inside an `AsyncLocalStorage` store. Every path that
   doesn't have a browser session uses this: MCP (the token's org), SCIM (the SCIM token's org), LTI (the
   platform's org), public links (the link's org), the scheduler (each org in turn), OAuth (the code's org).
2. Otherwise, the browser session: the `cf_session` cookie → `Session.orgId`, checked against an active
   membership in an active organization. Memoized per request.
3. Otherwise: **the query throws** ("No organization in this context"). There's no fallback to "all orgs" and no
   default org: a forgotten `withOrg` fails closed, never open.

**Defense in depth in the database.** Every per-org table has a `BEFORE INSERT OR UPDATE` trigger
(`carmia_org_guard`, created by the migration) that:

- fills `orgId` from the parent row when it isn't given (nested creates like `course.create({ data: { comments:
  { create } } })` can't forget it);
- rejects a row whose `orgId` differs from any parent it references (a comment on another org's course, a course
  in another org's folder, a share link on another org's course: all rejected by Postgres itself);
- rejects changing `orgId` on an existing row.

So even a query run through `rootPrisma`, raw SQL or the collab server can't make a row that points across orgs.

**Keeping the map complete.** `org-scope-map.test.ts` fails if a Prisma model isn't classified in `ORG_SCOPE`, if
an *org* model lacks an `orgId` column, or if a per-org table lacks its guard trigger in the migrations. A new
model can't ship unscoped by accident.

Raw SQL: the one `$executeRaw` (presentation heartbeat) runs after an access check on the course, and the guard
trigger covers its write.

## 3. Choosing an organization

- The session carries the **active org** (`Session.orgId`). Signing in picks the org you used last (or your only
  one); an **org switcher** in the account menu lists your organizations (only when there's more than one) and
  switches with a server action that updates the session and reloads.
- **No org slug in paths.** URLs stay `web.carmia.io/courses/<id>`. Ids are globally unique, so a URL already names
  its org. This keeps every existing link, bookmark, LMS package, review link and MCP connector working, keeps
  self-hosted installs byte-for-byte the same, and avoids routing every page twice. The cost: two tabs share one
  active org. That's what Rise, Figma's account switcher and Slack's web client do, and it's acceptable.
- **Deep links switch for you.** Opening `/courses/<id>` (or a notification) for a course in another of your orgs
  switches the session to that org and continues; a course in an org you're not in is "not found" (its existence
  isn't revealed).

## 4. Sign-up and invites under one host

- **Org sign-up** (`/signup`, on only with `ORG_SIGNUP=1`; the old `TENANT_SIGNUP` is read as a synonym) collects
  org name, your name, email and password. The request waits for an operator. **Approving it creates the
  organization in this install** (Organization + OrgSettings + owner membership; a new user, or the existing
  account if the email is already registered, in which case the chosen password is ignored), then emails the
  requester a sign-in link to `web.carmia.io/login`. No subdomain, and the host agent isn't involved.
- **Operators can also create an org directly** from Admin → Organizations.
- **Invites** (Admin → Members) add a membership. If the email has no account, one is created as today (temporary
  password or email invite). If it does, the person is added to the org and told; their password is unchanged.
- Users are global: one email, one account.

## 5. Integrations without subdomains

Every integration resolves its org from **something it already has that is unique install-wide**:

| Integration | How it finds the org |
| --- | --- |
| **SSO (OIDC)** | Sign-in page asks for the org's sign-in name when more than one org has SSO (`/auth/sso/start?org=acme`; a self-hosted install with one org keeps the one-click button). The pending-login cookie carries the org id; the callback uses that org's config. Links people by `Membership.ssoSubject` (per org). Just-in-time accounts get a membership in that org only. A session started by an org's SSO is **pinned** to it (`Session.ssoOrgId`): it can't switch to another org, so an org's identity provider can never be used to reach another org's data. An org that requires SSO can only be entered from a session its own SSO started. |
| **SCIM** | Bearer token → `OrgSettings.scimTokenHash` (unique across orgs) → that org. Users it creates join that org; deactivation suspends the membership, not the account. It can change a person's name/email only if they belong to no other org. |
| **LTI 1.3** | The LMS's `iss` + `client_id` (globally unique) → `LtiPlatform.orgId`. Registration links carry a token → the org that made it. `LtiState` holds the platform id. One signing key and JWKS URL per install (`LtiKey`), which is how LTI tools work. |
| **API tokens / MCP** | Token hash → `ApiToken.orgId`. Each token acts in exactly one org; the MCP request runs in `withOrg`. |
| **OAuth (Claude.ai, ChatGPT connectors)** | The consent screen shows the active org (with the switcher); the code and the tokens it mints carry that org; refresh keeps it. |
| **Share links, review links, live packages, file reviews, join codes** | Token hash / join code (unique install-wide) → the row's `orgId` → `withOrg`. The visitor's own session (if any) is ignored. |
| **Public player and assets** | `/assets/<key>` keys are 96-bit random names, served like a CDN (LMS packages need them without a login). The *library* (lists, metadata, rename, archive, delete) is org-scoped. |

## 6. Uploads and asset isolation

- The asset library rows are per-org (listing, search, folders, usage, archive, delete).
- Files stay under `ASSET_DIR/<key>` with unguessable keys, served publicly by key (immutable, CORS-open) because
  exported and live LMS packages embed them. Knowing a key is the capability; no list ever leaks another org's
  keys. (A per-org path prefix would change every published URL for no security gain.)
- File-review files (`data/assets/review/`) and course source files (`data/sources/`) are served only through
  org-scoped routes, never by key.

## 7. Background jobs

- The scheduler loops over **active** organizations and runs each org's work inside `withOrg(org.id, …)`
  (screenshot refresh schedules use that org's time zone and owners).
- Review reminders, notifications and email digests run per org the same way.
- Cleanup of install-level tables (expired sessions, LTI states) stays global.

## 8. Migrating existing single-org installs

One Prisma migration, `hosted_orgs`, written to be **idempotent** (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`,
guarded `UPDATE`s), so re-running it, or running it on an empty database, is safe:

1. Create `Organization` and `Membership`; insert the default org (`id = 'default'`, name from the old
   `OrgSettings.name`, slug `default`).
2. Move `OrgSettings` row `"org"` to `"default"` (creating it if missing).
3. Add `orgId` to every per-org table, backfilled to `'default'`, then `NOT NULL` + foreign key + index.
4. Create one membership per user (role, suspension, SSO subject, SCIM ids copied from the user row), then drop
   those columns from `User`. Every current owner becomes an install operator.
5. Point every session at the default org.
6. Install `carmia_org_guard()` and its triggers.

A self-hosted install upgrades with no new settings and looks exactly the same (one org, no switcher, no org
pages beyond what an operator sees).

## 9. The old per-subdomain tenant agent

Retired from the hosted path, but **kept for nightly backups** (decided while building). Its provisioning half
has nothing to do any more: `/api/internal/tenants` now answers every poll with `{ "work": [] }` (same agent
secret), so the agent idles. Its backup half (`pg_dump` of the main database, which now holds every org, plus any
older per-address installs still under `~/tenants`, optional NAS copy, `POST /api/internal/backups`) runs as
before; failures notify the install's operators and are audited in its first organization. `TenantRequest` is
kept as the org-request table (the provisioning columns, `port` and `setupTokenEnc`, are no longer written and
can be dropped in a later migration). Installs already created by the old agent, if any, keep running untouched;
folding one into an organization on the main install is a manual export/import and isn't built.
Self-hosting stays `deploy/selfhost/install.sh` with its own domain.

## 10. Rollout and rollback

Rollout (test first, then prod):

1. `pg_dump` the database.
2. Deploy the branch to test (`git push test main`): the migration runs; check the default org owns everything,
   existing users sign in, MCP tokens and live packages keep working, the isolation spec passes against it.
3. Leave the agent's systemd unit running (backups); it idles on provisioning.
4. Promote to prod. Sign-up stays off until `ORG_SIGNUP=1` is set deliberately.

Rollback: restore the pre-migration dump and redeploy the previous commit. (A down-migration that folds every
org back into one is deliberately not offered: once a second org exists, merging them would break isolation.)
Before a second org exists, rolling back by dump loses nothing.

## 11. Admin UI

- **Org switcher**: in the account menu, only for people in more than one org.
- **Org settings** (Admin → Settings): the org name now renames the organization. The sign-in name (slug) for
  SSO is edited in Admin → Single sign-on, beside the login URL it changes.
- **Members** (Admin → Members): per-org roles; add an existing account by email; suspend/remove from this org
  (not from Carmia).
- **Organizations** (Admin → Organizations, operators only): every org with member and course counts; create an
  org; suspend / reactivate (a suspended org's members can't enter it, and its share/review/live links and
  tokens stop working); pending sign-up requests with approve / decline.
- Help center: `docs/help/organizations.md`.

## 12. Isolation proof

`tests/orgs-isolation.spec.ts` (Playwright, API-level, against a real server and database) creates two orgs with
an owner and content each, then from org B attempts org A's: course pages, course API routes (read, update,
delete, export, shares, comments, live, questions, surveys, snapshots, presentations), asset library and
file-review files, brand kits, templates and banks, members, MCP tools (with an org-B token), share and review
links (via org-A tokens, viewed while signed in to B: they must show org A's content and never B's), LTI
(platform lookup per org), SCIM (org-B SCIM token can't see or change org-A users). Every attempt must fail.
Unit tests cover the scoping extension and the scoping map's completeness.

As built: LTI is exercised end to end with a stand-in LMS (its own JWKS, signed launches): A's LMS opens A's
course, B's LMS naming A's package is refused, B's deep-linking picker lists none of A's courses and posting A's
package back is refused. The database guard is tested directly (cross-org reference, org move, root row without
an org). Org switching, links that switch orgs, and suspension (sessions, tokens, links, SCIM, sign-in) are
covered too. A mutation check (reads unscoped in `lib/db.ts`) makes the suite fail.

Uploaded assets at `/assets/<key>` stay public-by-URL (unguessable 96-bit keys), as before: live packages and
exports load them from LMSs without a session. That's a capability, not an org check; the library listing,
search and metadata are org-scoped and tested.

**Merged with main (bulk import, font library).** `ImportBatch`, `ImportJob` and `FontFamily` are per-org
("org" in `ORG_SCOPE`); migration `20261220130000_hosted_orgs_imports_fonts` adds their `orgId` (existing rows
to `default`, jobs to their batch's org) and guard triggers (batch → folder/brand kit; job → batch/parent
job/course). `OrgSettings.brandEditors` needed nothing: OrgSettings is already one row per org. The import
queue is one queue for the install: it claims jobs and sweeps with `rootPrisma` (skipping suspended orgs), and
runs each job inside `withOrg(job.orgId)` as the uploader's membership role there (a disabled membership fails
the job). The isolation spec covers B against A's batches and jobs (list, read, dismiss, cancel, retry,
progress, upload) and fonts (API list, picker list, library page), plus the same person's batch not following
them into their other org.


## 13. Superseded: organizations are created outside the product (2026-12-20)

The owner decided that creating organizations doesn't belong in the product at all: only the hosted service's
operator creates them, and anyone who wants several tenants on their own hardware runs several servers. So:

- Removed from the studio: Admin → Organizations, `/signup` and its status page, `ORG_SIGNUP`/`TENANT_SIGNUP`,
  the sign-up request flow and table (`TenantRequest`, dropped by `20261220140000_operator_app`), operator
  notifications, and `User.operator` (dropped too). The first account on a new install is simply its owner.
- Kept: everything in §§1–12 about the data model, scoping, guard triggers, per-org SSO/SCIM/LTI/tokens/links,
  suspension, and the org switcher for people in several organizations.
- New: `/api/internal/orgs` (INTERNAL_SECRET, closed at the edge; `deploy/check-edge.sh`) and the private
  operator app `apps/operator` (docs/hosting/operator.md), which is its only client. New owners get a one-week
  setup link (`PasswordReset.kind = "setup"`) instead of a temporary password.
- Backup problems are reported to the owners of the install's first organization (docs/hosting/backups.md).
