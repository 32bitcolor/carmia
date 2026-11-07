# Screen capture and image refresh (design, 2026-11-06)

Owner request: let AI assistants (through MCP) capture screenshots of a web app (first use: the
JumpCloud Admin Portal and User Portal in a demo tenant) into CourseForge's image library, keep
them current with refresh runs, update the courses that use them, and route those updates through
review and sign-off before they are published to an LMS.

## Why a live browser, not a copy of the page

The portals are single-page apps that load their data from authenticated APIs after sign-in. A
copy of their HTML/CSS/JS renders empty or broken, and breaks again on every release. A real
headless browser session signed in to the demo organisation gives faithful screenshots and keeps
working as the interface changes. The renderer service (headless Chromium) already exists.

## Concepts

- **Capture profile** (organisation owners only): a target app. Name, start URL, allowed
  domains, sign-in (username, password and optional TOTP secret, encrypted at rest with a key
  derived from `SESSION_SECRET`; never returned to the browser or to AI assistants), sign-in mode
  (automatic, or custom steps), and the saved browser session (encrypted) so it doesn't sign in
  every time.
- **Capture recipe**: how to take one screenshot. Profile, name, path or URL, steps (go to, click,
  fill, press, hover, wait, scroll), viewport (width × height) and scale (1x/2x), an optional crop
  to an element, highlights (boxes, numbered callouts), redactions (blurred elements), ignore
  regions (dynamic areas skipped when comparing versions), and alt text.
- **Capture versions**: every capture of a recipe is an image asset. A refresh that finds the
  page changed adds a new version; old versions stay for comparison and rollback.
- **Image library**: every image asset (uploads, imports and captures), searchable, with where
  each is used.
- **Refresh run**: re-capture a set of recipes (all, a profile, or chosen ones), on demand or on a
  schedule. Each new capture is compared with the current version (pixel difference outside
  ignore regions); above the threshold it becomes a new version, and every course block that uses
  the old version is pointed at the new one, recorded as a pending image update.
- **Run report**: per run, recipes checked / changed / unchanged / failed (before, after, how
  much changed) and the courses and blocks updated, with each course's review status.
- **Review and sign-off**: owners of updated courses (and organisation owners) are notified in
  the app. The course shows "Image updates to review"; the reviewer sees each change before and
  after in place, keeps or reverts it, then signs off (audited). Publishing a course with
  unreviewed image updates (LMS export, live package) is blocked until sign-off.

## Status

- Phase 1 done 2026-11-06: profiles, recipes, versions, capture engine, Images page, MCP tools.
- Phase 2 done 2026-11-06: refresh runs (pixel comparison outside ignore regions; unchanged pages
  compare as identical, so the default threshold is 0.002%), new versions, live course updates
  recorded as CourseImageUpdate (pending), run reports (studio and MCP).
- Phase 3 done 2026-11-06: in-app notifications (sidebar Notifications, one per updated course
  to its owner and the organisation owners), the editor's Image updates panel (before/after, keep,
  revert, sign off; course owner or organisation owner), sign-off audited, LMS exports and live
  package create/publish blocked while updates are pending (409 with the reason). MCP
  list_image_reviews (read only: sign-off is a person's decision). Email and Slack: backlog.

- Scheduled runs done 2026-11-06: per profile, daily or weekly at an hour in the organisation's
  time zone (Admin → Settings), started by a background scheduler (src/instrumentation.ts →
  lib/scheduler.ts, one conditional update claims each run). Runs record their trigger.
- Notifications delivered 2026-11-06 (lib/notify.ts): in the app, by email (SMTP_URL, MAIL_FROM;
  each person picks kinds in Account → Notifications) and to a Slack incoming webhook (encrypted;
  owners pick kinds). Kinds: image-review, refresh-failed, review-comment.

- Capture every page done 2026-11-06: renderer `POST /discover` follows links breadth first
  (links only, allowed hosts, never sign-out or data-changing links, one example per id-style
  route, page/depth/time limits); a crawl run (trigger "crawl") adds a recipe per new page and
  captures them. Studio: Images → Capture every page. MCP: discover_pages, capture_all_pages.

## Phases

1. Profiles, recipes, the capture engine (renderer `POST /capture`), the image library page,
   and MCP tools (list_capture_profiles, capture_screenshot, recapture, list_images).
2. Refresh runs: compare, versions, course updates, run reports (studio page and MCP).
3. Review and sign-off, in-app notifications (email and Slack later, same events), publishing
   gated on sign-off.

## Safety

- Captures only navigate within a profile's allowed domains; subresources from other public hosts
  load, private network addresses never do (except in development with `CAPTURE_ALLOW_PRIVATE=1`).
- Only organisation owners create or edit profiles; editors use them. Every capture is audited.
- Profiles should point at demo tenants, not production: captures click through the app.
- Credentials are write-only in the studio; the renderer receives them per request over the
  internal network (authenticated with `INTERNAL_SECRET`).
