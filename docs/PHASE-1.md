# Phase 1 progress

## Step 1: performance budget and quality gates ✅ (2026-10-29)

- **Bundle budget met: 142 KB gzipped initial JS**, down from 190 KB. The course is validated and its light/dark themes precomputed at build time (`virtual:cf-course`). Zod and the colour engine load only for `?review`, `?theme=` or `?src=`. `pnpm --filter @courseforge/player build` fails if the budget is exceeded (`scripts/check-budget.mjs`).
- **New gates**, all green (52 Playwright tests in total):
  - `keyboard.spec.ts`: 6 keyboard-only journeys (cover, continue gate, accordion, tabs with arrows/Home/End, flashcards, knowledge check, sidebar focus visibility).
  - `visual.spec.ts`: 12 screenshot baselines (meridian light desktop, nocturne dark desktop, meridian mobile × cover + 3 lessons), stable across runs. Update deliberately with `npx playwright test visual --update-snapshots`.
  - `motion-perf.spec.ts`: 4× CPU throttle, p95 frame time 16.7 ms (60fps), under 1% dropped frames.
  - `a11y.spec.ts`: 32 runs, zero WCAG 2.2 AA violations (unchanged).
- **Fixes:** blocks scrolled past by a fast jump now enter immediately (MOTION-SPEC §6). The "Up next" card stays hidden until every Continue gate is open.
- **Hosting:** dev and prod VMs with push-to-deploy (see `DEPLOY.md`).

## Step 2: studio shell ✅ (2026-10-30)

- **`apps/studio`** (AGPL): Next.js 16 + Prisma 7 / Postgres.
  - First-run owner setup, protected by `SETUP_TOKEN` on public servers.
  - Email/password sign-in: scrypt hashes and a signed, httpOnly session cookie.
  - Course dashboard with covers, brand colours and lesson counts.
  - Create a course from a blank or sample template; JSON export.
- **`packages/collab`** (MIT): the course as a Yjs document. Validated operations (add, update, move, duplicate and delete for blocks and lessons) used by every editor. Invalid edits are rejected and rolled back. 5 tests, including concurrent edits from two editors converging.
- **`apps/collab`** (AGPL): Hocuspocus server.
  - Per-course tokens from the studio (10 min); viewers are read-only.
  - Debounced persistence to Postgres; flushes on shutdown.
- **Course workspace:**
  - Live sync over websocket, presence avatars, saved/offline status.
  - Lesson outline with add lesson, inline course and lesson titles, theme switcher.
  - The canvas is rendered by the shared block renderer.
- **Verified end to end on the public dev URL** (`tests/studio-collab.e2e.mjs`): two browsers on one course, title/theme/lesson edits appear live in the other, survive reload, export correctly, no errors.
- **Deploy:** edge nginx (`/` studio, `/collab` websocket, `/demo/` player), Postgres, one-shot migrate job, secrets in the server's `.env`.

## Next: step 3, editing on the canvas

WYSIWYG editing directly on the rendered blocks:
- hover toolbar (variant, style, move, duplicate, delete) and a slash-command block picker
- drag to reorder
- inline rich text (Tiptap bound to Yjs)
- undo/redo (Y.UndoManager)
- style panel (surface, width, padding, entrance)

Then step 4 hardens the core blocks for editing, each passing every gate.
