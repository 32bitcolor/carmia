# Developing Carmia

## Local stack

```bash
pnpm install
podman start cf-postgres 2>/dev/null || podman run -d --name cf-postgres -e POSTGRES_USER=courseforge \
  -e POSTGRES_PASSWORD=courseforge -e POSTGRES_DB=courseforge -p 127.0.0.1:5433:5432 docker.io/library/postgres:17-alpine
(cd apps/studio && npx prisma migrate deploy)

# collab server (:3200)
(cd apps/collab && DATABASE_URL=postgresql://courseforge:courseforge@localhost:5433/courseforge \
  COLLAB_SECRET=dev-collab-secret-change-me-0123456789abcdef node src/server.ts)

# player builds (the studio's live preview and web export use them)
pnpm --filter @carmia/player build && pnpm --filter @carmia/player build:export

# studio (:3100, reads apps/studio/.env.local; copies sample media + player into public/)
pnpm --filter @carmia/studio dev
```

Create the first account at http://localhost:3100/setup. The Playwright suites expect `owner@courseforge.local` / `dev-password-123`.

## Gates (run before every merge)

| Gate | Command |
|---|---|
| Likely mistakes, including React's hook rules (`.oxlintrc.json`) | `pnpm lint` |
| Types | `pnpm -r typecheck` |
| Unit (contrast contract, collab ops, Rise import) | `pnpm test` |
| Rise import fidelity on a real export (nothing lost, block by block; exits 1 on a loss) | `node packages/import/scripts/rise-fidelity.ts <export.zip> [--md out.md]` |
| Player budget (≤150 KB gz initial JS) | `pnpm --filter @carmia/player build` |
| Player: axe, keyboard, visual baselines, 60fps | `cd apps/player && npx playwright test` |
| Studio: axe on every surface, members + two-user collaboration, sidebar + drawer navigation, library search/filters/views, sharing (private courses, people, team folders, org visibility, shortcuts, MCP obeys the same rules) | `cd apps/studio && npx playwright test` (needs the local stack) |
| End-to-end scripts | `node apps/studio/tests/studio-editor.e2e.mjs <dir>` and `UPLOAD_FILE=<jpg> node apps/studio/tests/studio-step4.e2e.mjs <dir>` |

CI (`.github/workflows/ci.yml`) runs all of these on every push and pull request. The studio job builds the stack as it ships (`apps/studio/tests/ci/stack.sh`: Postgres, collab, renderer, a mail stand-in, the standalone studio, the owner account) and runs the specs plus the end-to-end scripts listed in `apps/studio/tests/ci/run-e2e.mjs`. To reproduce it locally against a throwaway database:

```sh
podman exec cf-postgres createdb -U courseforge courseforge_ci
DATABASE_URL=postgresql://courseforge:courseforge@localhost:5433/courseforge_ci apps/studio/tests/ci/stack.sh
cd apps/studio && npx playwright test && node tests/ci/run-e2e.mjs   # or name scripts: run-e2e.mjs quiz deck
```

Stop the servers afterwards with the pids in `$CI_LOGS/pids`.
| Brand kits (needs the renderer on :3300 and internet) | `node apps/studio/tests/brand.e2e.mjs <dir>` |
| Editor features (Paste list, Find and replace, Survey block, survey results) | `node apps/studio/tests/parity.e2e.mjs <dir>` |
| Editing over MCP (single fields beside someone typing, tables, alt text, glossary, images, and every course tool tried without access) | `node apps/studio/tests/mcp-editing.e2e.mjs` |
| Quizzes over MCP | `node apps/studio/tests/quiz.e2e.mjs <dir>` |
| Custom canvas (MCP + canvas editor) | `node apps/studio/tests/canvas.e2e.mjs <dir>` |
| Translation (XLIFF out/in, linked Arabic course, re-import, MCP translate into German) | `node apps/studio/tests/translations.e2e.mjs` |
| Multi-language publishing (website, SCORM and cmi5 with translations over MCP; the exported website's language picker, menu switch to Arabic and kept progress; share link with ?lang=; languages in the share link and LMS dialogs) | `node apps/studio/tests/multilang.e2e.mjs` (needs `pnpm --filter @carmia/player build:export`) |
| Translation glossaries (CSV import, upsert/remove over MCP; terms in get_translation_units and the XLIFF Glossary module; apply_translation and XLIFF imports checked against it; the glossary page (axe) and the translations dialog's glossary choice) | `node apps/studio/tests/glossaries.e2e.mjs` |
| Reviewer text suggestions (a reviewer suggests new wording for a translated block in the review room, axe; the editor's Apply suggestion changes the translation; wrong line count refused; list_review_comments / apply_review_suggestion, stale and force) | `node apps/studio/tests/suggestions.e2e.mjs` |
| Importers (Word, PowerPoint, PDF, Rise zip through Import…; Markdown and .pptx over MCP import_course; errors) | `node apps/studio/tests/import.e2e.mjs` |
| Inline preview (MCP Apps: a spec-following test host renders the ui:// resource in a sandbox under its declared CSP, handshake, app-only tool, player, deep link, full screen, open link) | `node apps/studio/tests/mcp-app.e2e.mjs` |
| Real Moodle (lab LXC 114 at http://10.0.1.237: SCORM 1.2, 2004 and live packages uploaded through Moodle's form; resume, retry, review mode, new attempt, grades) | `MOODLE_LAB_KEY=… node apps/studio/tests/moodle.e2e.mjs [scorm12\|scorm2004\|live]` (the key is in the lab's `/var/moodledata/cflab.key`) |
| LTI 1.3 against the same Moodle (dynamic registration, deep linking, launch, resume on another device, gradebook 50 then 100, results, security). Run the studio on the LAN address so Moodle can reach it: `PUBLIC_URL=http://<LAN IP>:3100 pnpm --filter @carmia/studio dev`. The lab allows outbound calls to 10.x and port 3100 (`curlsecurityblockedhosts` without 10.0.0.0/8, `curlsecurityallowedport` plus 3100); a stock Moodle refuses them | `MOODLE_LAB_KEY=… [MOODLE_TOOL_ID=1] node apps/studio/tests/lti.e2e.mjs` |
| Self-hosted install (run `deploy/selfhost/install.sh` on a fresh Docker machine, then: setup, collab, uploads, renderer, exports, import, MCP, /demo, docs) | `STUDIO_URL=… SETUP_TOKEN=… node apps/studio/tests/selfhost-smoke.e2e.mjs` |
| First-run setup on a fresh install (owner account, then /welcome: organization and brand, email, invites with links, sample course, MCP address; axe at 1440 and 390; an invited member signs in) | `SETUP_LINK=… node apps/studio/tests/first-run.e2e.mjs [screenshots dir]` |
| The player at `/demo` under its content security policy (the whole showcase course, injected script, a code block in the studio's preview and in the renderer; a hosted studio only, since the policy comes from the player's own web server) | `STUDIO_URL=… STUDIO_EMAIL=… STUDIO_PASSWORD=… node apps/studio/tests/demo-policy.e2e.mjs` |
| Rebuild the showcase demo course (`examples/showcase/meetings-that-matter.json`, served at `/demo/tour/`) | `node apps/studio/scripts/build-showcase.mjs` (fails if the course checker finds errors) |
| File review (video, PDF and image review outside a course: anchors, pins, versions, link rules, CSV, MCP tools; needs internet for the MCP part) | `node apps/studio/tests/file-review.e2e.mjs <dir with clip.mp4 clip2.mp4 doc.pdf mock.png fake.pdf>` |
| Live packages (MCP, strict SCORM LMS on another origin, publish, resume, turn off) | `node apps/studio/tests/live.e2e.mjs` (needs `pnpm --filter @carmia/player build:export`) |
| Review links, comments and PDF export (needs the renderer) | `node apps/studio/tests/review.e2e.mjs <dir>` |
| LMS conformance (SCORM 1.2/2004 strict runtime; xAPI and cmi5 against a real LRS) | Start the LRS once: `podman run -d --name cf-lrs -p 127.0.0.1:8090:8080 -e LRSQL_API_KEY_DEFAULT=cfkey -e LRSQL_API_SECRET_DEFAULT=cfsecret -e LRSQL_ADMIN_USER_DEFAULT=admin -e LRSQL_ADMIN_PASS_DEFAULT=admin-pass-123 -e LRSQL_ALLOW_ALL_ORIGINS=true docker.io/yetanalytics/lrsql:latest`, build the export player (`pnpm --filter @carmia/player build:export`), then `node apps/studio/tests/lms.e2e.mjs [scorm12\|scorm2004\|xapi\|cmi5]` |

Update visual baselines only on purpose: `npx playwright test visual --update-snapshots`, after checking the diffs.

## Adding an MCP tool

The MCP server is `apps/studio/src/lib/mcp/`: `server.ts` builds it and registers each area's tools in a fixed order
(the order clients list them in); the tools themselves are in `tools/<area>.ts` (courses, preview, folders, brand,
quizzes, content, editing, deck, media, captures, capture-editing, images, delivery, lms, reviews, file-reviews,
account), and the helpers they share (`ok`, `fail`, `page`, the zod argument schemas, `toolContext`) are in
`shared.ts`. Add a tool to its area's `register…Tools` with `tool(name, config, run)`: errors become MCP errors, and
access checks go through `assertCourse` so MCP obeys the editor's rules. Course changes go through `live(…, true)`,
which makes them all or nothing. Say what the tool does to its surroundings in `annotations.ts`, and add it to
`published-tools.json`; the reference in the help is made from the server itself. The conventions are in `docs/MCP.md`.

## Adding a block

1. Schema in `packages/schema/src/blocks.ts` (add it to the `Block` union), plus entries in `catalog.ts` (`BLOCK_CATALOG`) and `starters.ts` (`BLOCK_SCHEMAS`, `starterBlock`). The type system then forces the rest.
2. Component in `packages/blocks` registered in `BLOCK_COMPONENTS`. Use `Txt` / `Rich` with a `field` path for inline editing.
3. Icon in `apps/studio/src/components/editor/BlockPicker.tsx`.
4. Styles in `packages/blocks/src/styles/index.css`, using tokens only. Inner elements must not use the bare `cf-<type>` class (that's the section's).
5. Add it to the golden sample and run every gate. The inspector form is generated automatically.

## Other browsers

The player's specs, the studio's specs and the end-to-end scripts run in Chromium by default. `BROWSER=firefox` or
`BROWSER=webkit` (Safari's engine) runs the same ones there:

```sh
cd apps/player && BROWSER=webkit npx playwright test --project=functional
```

The **Browsers** workflow does this on every push to `main`, and on `browsers/**` branches, so a fix can be tried in all
three without installing them. WebKit isn't Safari on an iPhone: `apps/player/tests/phone.spec.ts` checks every block at
phone size, but try anything touch-related on a real one too.

Things that have bitten us:

- `backdrop-filter` is off limits in the studio and in blocks (`apps/studio/src/no-backdrop-blur.test.ts` checks). Over the whole
  window it makes WebKit redraw everything for every change on the page, a blinking cursor included. On small things
  that repeat, it's worse: two blurred buttons on each course card took a page of 11 courses past 2.5 GB in seconds.
- Firefox leaves the keyboard inside an iframe when a click there makes the parent call `focus()`. Call `window.focus()`
  first.
- Something slid or faded out of sight is still in Tab order and read out. Hide it with `visibility: hidden` once it's
  gone, or don't render it.
- Text that's still fading in fails contrast checks. `tests/steady.ts` and `tests/settled.mjs` wait for it.
- Preventing `pointerdown`'s default cancels a tap in WebKit. To keep focus (and a phone's keyboard) where it is while
  a button is pressed, prevent `mousedown`'s.
- WebKit keeps every event in an iframe sandboxed without `allow-scripts` from the page around it. Captures use
  `captureSandbox()` (packages/capture), and `apps/studio/tests/capture-frame.spec.ts` checks nothing in them can run.
- In Playwright's WebKit, `page.close({ runBeforeUnload: true })` doesn't close a tab that has no `beforeunload`
  listener, so its `pagehide` never comes. Add an empty one in the test.
