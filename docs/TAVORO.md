# Sign in with Tavoro

CourseForge and Tavoro are a connected suite (decided 2026-11-09). Tavoro is the identity hub:
CourseForge signs people in with Tavoro over a small OpenID Connect code flow (PKCE, HS256
id_token signed with the client secret) and syncs Tavoro's member list every five minutes.

The protocol, the plan for the rest of the suite, and the gotchas live in Tavoro's
[`docs/SUITE.md`](https://github.com/32bitcolor/tavoro/blob/main/docs/SUITE.md).

Here:

- `apps/studio/src/lib/tavoro.ts`: connection key, authorize URL, code redemption and token checks,
  account linking (`accountFor`), member sync (`syncTavoro`, run by `lib/scheduler.ts`).
- `apps/studio/src/app/auth/tavoro/{start,callback}`: the browser side; pending state in the
  encrypted `cf_tavoro` cookie.
- Roles: `OrgSettings.tavoroRoles` (default on) maps Tavoro ADMIN → OWNER, others →
  `tavoroNewRole`, at sign-in (`accountFor`) and every sync (`followTavoro`); Members locks those
  roles. Never demotes or suspends the last active owner.
- Admin → Settings → Sign in with Tavoro (`saveSettingsAction` section `tavoro`); login page button
  and Tavoro-only mode; sidebar **Tavoro** link.
- Env: `TAVORO_SYNC_MS` (default 300000). `PUBLIC_URL` must be the address Tavoro was given.
- Test: `apps/studio/tests/tavoro.e2e.mjs` (43 checks; Tavoro on :3100, studio on :3300).
- User help: `docs/help/sign-in-with-tavoro.md`.

## Course links (suite step 2)

- `apps/studio/src/lib/suite-api.ts` + `app/api/suite/courses/route.ts`: the API Tavoro calls to
  search, summarise and create courses (client secret; people named by Tavoro `sub`, access per
  their CourseForge account).
- `app/api/courses/[id]/tavoro` + `components/editor/TavoroLinks.tsx`: the editor header's link to
  the Tavoro card(s), from Tavoro's `/api/suite/course-links`.
- Test: `apps/studio/tests/tavoro-courses.e2e.mjs` (25 checks; needs the collab server too).

## Storyboard → course (suite step 3)

- `packages/import/src/storyboard.ts` (`storyboardToCourse`): screens → lessons via the Markdown
  importer; builder-only text → build notes. Unit test `storyboard.test.ts`.
- `apps/studio/src/app/api/suite/storyboards/route.ts`: creates the course and the build-note
  comments (author "Storyboard", `context` = label).
- Test: `apps/studio/tests/tavoro-storyboard.e2e.mjs` (31 checks).

## Reviews → Tavoro (suite step 4)

- A review link makes **one** Tavoro card (on the board of the card the course is linked to);
  each reviewer's top-level comment is a **subtask**, ticked when the comment is resolved. Protocol
  and rules: Tavoro `docs/SUITE.md`, "Step 4".
- `apps/studio/src/lib/tavoro-reviews.ts`: `queueReviewSync` (called from `lib/reviews.ts` when a
  link is created or revoked, a comment is added, or one is resolved or re-opened) sends the
  review's whole state to Tavoro's `/api/suite/reviews`. `ReviewLink.tavoroSyncPending` marks one
  that hasn't got through (Tavoro down, or the course has no linked card yet); the scheduler tick
  retries up to 25 of them, for 30 days after the link was made. `tavoroCard` holds the card's key
  and URL, shown in the Share dialog. One sync per link runs at a time.
- Nothing is sent when Tavoro isn't connected. The review link's secret URL is never sent.
- Test: `apps/studio/tests/tavoro-reviews.e2e.mjs` (29 checks; Tavoro on :3100, studio on :3300,
  collab on :3200, scheduler tick of a few seconds).

## Live packages and learner results (suite step 5)

- A course's summary (`/api/suite/courses`, `suite-api.ts`) now has `live`: how many live packages
  it has, their standards, the latest version, launches and last launch, and `results` rolled up
  from the players' anonymous reports (sessions, completed, passed, failed, average score and
  progress). Tavoro refreshes it with the rest of the summary, so there is nothing new to push.
- The player (`apps/player/src/lms/load.ts`, `withProgressReports`) wraps the LMS adapter of a
  live package: on every save and at the end it POSTs `{session, status, progress, score}` to the
  package's `events` URL (`/api/live/<token>/events`, `recordLiveEvent` in `live-packages.ts`).
  `session` is 16 random bytes made in the browser, so no learner is identified. The body is
  `text/plain` so it needs no CORS preflight and `keepalive` lets it survive the page closing.
  Packages made before this have no `events` URL in their shim, so they report launches only.
- `LiveSession` is one row per launch, unique on (package, session). A result only moves forward
  (a late "incomplete" can't undo "passed"), numbers are clamped, and a package accepts at most
  600 new launches a minute. The token is public inside an LMS, so treat the numbers as advisory.
- Test: `apps/studio/tests/live.e2e.mjs` (the "step 5" block).

## Reviews, both ways (suite step 4 follow-ups)

- `POST /api/suite/review-comments {comment, resolved}` (`setCommentFromTavoro`): Tavoro ticked or
  unticked a comment's subtask, so the comment is resolved or re-opened here, and the review is sent
  back (it finds Tavoro already in step). Top-level comments only.
- Each comment in the review payload now has `createdAt`, `resolvedAt` and `replies`
  (`{id, author, text, createdAt}`), which Tavoro shows as comments on the subtask and uses for its
  turnaround report.
- `backfillReviewSyncs` (scheduler tick): review links that were never sent and are still in use (not
  turned off, not expired) are marked pending once Tavoro is connected. The retry window is 30 days
  from creation, or for as long as the link is in use.
