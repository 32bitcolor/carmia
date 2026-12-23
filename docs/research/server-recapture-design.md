# Server-side recapture: design

Status: approved direction (maintainer, 2026-12-21). Replaces the screenshot-recipe capture that sits behind
`FEATURE_SCREEN_CAPTURE` (pulled in 3d279e1 because it wasn't reliable).

## Why the old one failed

- **Sign-in was scripted.** It stored a username, password and optional TOTP secret, then guessed fields with
  selectors (`USER`, `PASS`, `OTP` in `apps/renderer/capture.mjs`) or replayed hand-written login steps. Real
  sign-ins aren't like that. JumpCloud's admin portal asks for the email on one screen, the password on a second,
  then MFA (push, TOTP or a security key) on a third, sometimes through an SSO redirect. The guesses broke, and
  push and WebAuthn could never be scripted at all.
- **It held secrets** (passwords, TOTP seeds) that a training tool shouldn't need.
- **It produced flat PNG screenshots** from recipes, a second capture system next to Carmia Capture's editable
  HTML screens. Edits didn't carry over, and nothing tied a recipe to the screen a designer actually used.

## Principles

1. **Carmia never handles the password.** The person signs in themselves, however the app asks.
2. **One capture engine.** Server-side recapture produces the same `cf-capture/1` screens as the extension, through
   the same serializer, and ends in the same recapture review (before/after, edits carried over, keep or discard).
3. **Nothing reaches learners unreviewed.** Results wait in **Review recaptures**; kept screens flow into courses
   through Update courses and the image sign-off (shipped 2026-12-22).
4. **Off unless turned on**, per organization, with the server-wide `FEATURE_SCREEN_CAPTURE` as the operator's
   kill switch.

## The pieces

### 1. Switch (Admin → Settings → Server recapture)

`OrgSettings.serverRecapture` (boolean, default off). Only owners change it; it's audited. With it off, nothing
below is shown or runs. The operator's kill switch is its own variable, `SERVER_RECAPTURE=off` (not
`FEATURE_SCREEN_CAPTURE`, which stays off on hosted servers while the old recipe screenshots are pulled).

### 2. App connections: live sign-in

An **app connection** belongs to a capture collection (or is shared by several): start URL, allowed hosts, and an
encrypted saved session.

**Connect** opens a live view of a server browser inside Carmia:

- The renderer opens a Chromium page at the start URL in an isolated context (the guarded proxy and private-IP
  rules from `capture.mjs` still apply).
- Frames stream to the studio page with CDP `Page.startScreencast` (JPEG, ~10 fps, only while someone watches).
  Mouse, wheel and keyboard events go back with `Input.dispatch*`. Text goes through `Input.insertText`, so
  password managers' autofill in the person's own browser can't reach it, and nothing typed is logged or stored.
- Transport: the studio proxies the renderer over the internal network. Frames by long-poll (or SSE where the edge
  passes streams), input by small POSTs. Sign-in pages are light, so this is enough and needs no new public port.
- The person signs in: email, password, SSO redirect, push approval on their phone, authenticator code. A security
  key or passkey can't be forwarded to a remote browser; the connect screen says so and suggests a push or code
  method for the capture account.
- **I'm signed in** saves Playwright `storageState` (cookies and local storage) for the allowed hosts, sealed with
  the existing AES-GCM `seal()` in `lib/capture.ts`, and closes the page. Only the session is kept: no password,
  no MFA secret.
- A live session times out after 10 minutes idle and is one per person at a time.

**Health and reconnect.** Before every run, and once a day while a schedule is on, the renderer opens the start URL
with the session and checks it didn't land on a sign-in page (redirect to another host, a password field, or the
start URL's own login path learned at connect time). When it has expired, the run stops before doing anything and
the collection's maker and the owners get **"Reconnect to <app>"** with a link straight into the live sign-in. A
keep-alive visit (no clicks) can extend sessions that slide.

Recommendation printed on the connect screen: use a dedicated demo or training account, with push or code MFA.

### 3. Getting to each screen

A screen records its URL and what was clicked next (`click.cf`), and a capture session is an ordered walk, so the
path to most screens is already known:

- **By URL** when the screen's URL opens it directly (most SaaS admin pages).
- **By path** otherwise: from the nearest earlier screen that opens by URL, replay the recorded clicks forward,
  finding each clicked element on the live page with the re-anchoring engine (`packages/capture/src/reanchor.ts`:
  role, name, text, position) rather than brittle selectors.
- The extension also starts recording the minimal steps it already sees (navigation, clicks, typed text into
  non-password fields, chosen options) with each screen, so open menus and filled forms replay too.
- Before capturing, wait for the page to settle with the same rules as the extension (`settle.ts`).

When a step can't be found, that screen is reported with a picture of where it stopped and **Recapture in Chrome**
as the fallback. The run carries on with the next screen.

### 4. Capturing

The renderer injects the extension's serializer (`apps/capture-extension/src/serialize.ts` plus the page patches,
bundled for injection) into the page, collects assets through the session's own request context, and uploads the
result as a pending recapture with `createRecapture` (`lib/capture-recapture.ts`). Edits carry over exactly as in
the extension, and unchanged screens (same text and layout after carrying edits) are marked unchanged and skipped
in the review.

### 5. Runs and schedule

- **Recapture now** on a collection, or on a schedule (weekly or monthly, set on the collection next to the
  reminders shipped 2026-12-22), one run at a time per connection, screens in order.
- A run page shows live progress, then a report: recaptured, unchanged, failed (with the stop picture), and the
  courses each changed screen feeds.
- Results go to **Review recaptures** (existing); notifications: "N screens changed in <collection>", or
  "Reconnect to <app>".

### 6. Security

- Sessions sealed at rest; opened only in the renderer over the internal network.
- Top-level navigation limited to the connection's allowed hosts; private addresses blocked (unchanged rules).
- Redaction: the serializer already empties password fields; the connection's hide rules apply to every capture.
- Audit entries: switch changed, connection created or reconnected, run started, recapture kept.
- Deleting a connection deletes its session at once.

## Phases

1. Switch, app connections with live sign-in, session health and Reconnect. Testable alone: connect to an app,
   see "Signed in" or "Reconnect". **Built 2026-12-21**: `apps/renderer/live.mjs` (screencast, input, finish,
   session check; `test/live.test.mjs`), `lib/app-connections.ts` (+ tests), Captures → App connections,
   `tests/server-recapture.e2e.mjs` against the `/e2e/portal` stand-in (`E2E_FIXTURES=1`, test servers only).
2. Server capture of a screen by URL into the recapture review (serializer injection, assets, carried edits).
   **Built 2026-12-21**: the extension's serializer and page patches built for injection
   (`apps/capture-extension/src/server-capture.ts`, `server-patches.ts`; `build.mjs --server`; the renderer image
   builds them), `apps/renderer/recapture.mjs` (+ `test/recapture.test.mjs`), `lib/server-recapture.ts` (+ tests),
   "Recapture all from server" / "From server" buttons, MCP `recapture_from_server`. Restores the page's own scroll,
   not inner panels'; no clicks (phase 3).
3. Paths: replay recorded clicks with re-anchoring. **Built 2026-12-23**: `packages/capture` `path.ts` (which clicks lead
   to a screen), `reanchor.ts` `printOf`/`findElement` (the same button on the live page), `click-safety.ts` (which
   clicks may be repeated: only ones that open something, by the maintainer's decision, with no override), and a guard
   in `recapture.mjs` that refuses requests that would change something. Typed text isn't recorded or repeated.
4. Runs, schedule, report, notifications. **Built 2026-12-23**: `lib/server-recapture-runs.ts`,
   `/captures/[id]/runs/[runId]`, `capture-same.ts` (unchanged screens aren't put up for review). The old recipe
   screenshot system is removed.

## Verification

- Unit: session health classification, step replay against fixtures, sealing.
- e2e on test: a fixture app on the test server with an email → password → code sign-in on separate pages, live
  sign-in driven through the streamed view, a run that recaptures by URL and by path, the review, and Update
  courses.
- Manual: the JumpCloud admin portal with a training account and push MFA (the case that broke before).

## Addendum 2026-12-21: optional saved sign-in

At the user's request, connections can also keep a sign-in (username, password, TOTP secret), with safeguards:
a second owner switch (`OrgSettings.serverRecaptureSignIn`, off; turning it off deletes every saved sign-in);
values sealed and write-only (never rendered or returned, not even to MCP); typed only into https pages on the
connection's sites (`autoLogin(page, creds, hosts)` in the renderer); used by the daily check (signed-out
connections with a sign-in are retried once a period) and by server recapture (signs in, then retries once);
every save, removal and automatic sign-in audited without values. Live sign-in stays the default.

Later the same day: the live view opens signed in (session, else saved sign-in, done in a hidden context before anything
is streamed), only for the person the session or sign-in belongs to (`connectedById`, `credentialsById`). Site changes
delete the saved sign-in; blank fields keep values only for whoever saved them; one sign-in at a time per connection;
no automatic retry after a failure (`signInFailedAt`); a one-time code is never used twice; `signInState()` waits for
a definite answer and never calls an undecided page signed in.
