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

## Step 3: editing on the canvas ✅ (2026-10-30)

- **Editing happens on the real renderer.** `@courseforge/blocks` has an optional editing context (`EditingProvider`, `Txt`, editable `Rich`). The studio provides it; the player never does, so learners get identical output (visual baselines unchanged) and the bundle grew only 0.7 KB.
- **Inline editing** of headings, body text, list and accordion items, process steps, stat labels, captions, quote attributions and knowledge-check questions. Accordions open fully in the editor.
- **Rich text** via Tiptap, supplied by the studio. A bubble menu offers bold, italic, underline, highlight, link and lists. Output stays within the ADR 0003 HTML subset.
- **Canvas:**
  - selection and a floating toolbar (drag grip, settings, move, duplicate, delete)
  - drag to reorder with spring layout animation
  - "+" inserters between blocks
  - searchable, keyboard-driven block picker (`/`), with starter content for every block type
- **Inspector generated from each block's JSON Schema.** It covers layout variants with descriptions and every content field: add/move/remove items, media with a click-to-set focal point, enums, numbers, toggles, rich text. It also has a style tab (surface swatches rendered in the course theme, width, spacing, entrance, stagger). New blocks get an inspector automatically.
- **Undo/redo** via `Y.UndoManager`, covering local changes only, so it never reverts a co-editor. Discrete actions are single steps; typing merges.
- **Keyboard:** `/` insert · `↑↓` select · `Alt+↑↓` move · `Ctrl+D` duplicate · `Del` delete · `Esc` · `Ctrl+Z` / `Ctrl+Shift+Z`.
- **Collaboration:** co-editors' selected blocks are outlined in their colour with a name label. Invalid edits (e.g. removing a required item) are refused with a toast and rolled back.
- **Verified** (`tests/studio-editor.e2e.mjs`, 10 steps): inline and rich-text edits sync live to a second browser, insert via `/`, inspector layout and background changes, list items, keyboard reorder, single-step undo, minimum-item guard, Delete, persistence across reload, zero console errors. All gates green: 28 unit tests, 52 Playwright tests, player 142.8 KB.
- **Fixes along the way:** expression-bodied effects returned values that React called as cleanup functions. The edge proxy now re-resolves containers per request (no 502s after deploys).

**Known limitations:**
- Two people typing in the *same* text field at the same moment resolve last-writer-wins. Per-field text CRDTs come later (ADR 0003).
- Images are URLs only; uploads come with asset storage.
- Tab titles, flashcard faces and knowledge-check choices are edited in the inspector, not inline.

## Step 4: lessons, preview, images, studio accessibility ✅ (2026-10-30)

- **Lesson outline:** drag to reorder, rename (double-click or menu), duplicate (fresh block ids), delete with a confirm step. All undoable.
- **Live learner preview:** the real player in an iframe, fed the live document over same-origin `postMessage` (player `?embed` mode), so it shows unsaved edits as you type. Desktop/tablet/mobile sizes and open-in-new-tab.
- **Image uploads** (`/api/assets`):
  - accepts JPEG/PNG/WebP/GIF/AVIF; SVG is refused because it can carry scripts
  - sharp pipeline: EXIF rotation, metadata (incl. GPS) stripped, long edge capped at 2400 px, WebP output
  - stored on the `assets` volume and served immutable
  - upload, drop or paste in the inspector, or drop a file straight onto an image block
- **Free stock images:**
  - Openverse, falling back automatically to Wikimedia Commons; licences limited to CC0, public domain, CC BY and CC BY-SA
  - picks are imported, not hotlinked, with credit and alt text prefilled
  - the server only fetches by provider id, and keeps recent results' metadata so imports don't depend on a second upstream call
- **Studio accessibility gate** (`apps/studio/tests/a11y.spec.ts`): zero WCAG 2.2 AA violations across login, dashboard, editor, inspector (content and style), block picker, lesson menu, preview chrome and stock picker. Fixed along the way: field names on editable text, contrast, the picker's listbox pattern, button names, reduced motion in studio chrome.
- **Your review fixes:**
  - The formatting toolbar was unreadable because the renderer's unlayered button reset overrode Tailwind's layered utilities. Resets now live in `@layer cf-reset`.
  - Both toolbars are now light studio chrome.
  - Selection uses an accent tint; the focus ring is quieter.

**Known:**
- Openverse is sometimes degraded; the Commons fallback covers it.
- Assets are on local disk; an S3 adapter can come later.

## Next

- Phase 1 wrap-up: harden the remaining blocks in edit mode.
- Phase 2: MCP server.
