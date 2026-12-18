# Plan: closing the 2026-12-17 Rise gaps

The gaps are listed in `rise-parity-audit-2026-12-17.md`. Items 10 (Thinkific) and 11 (Drive/OneDrive alerts) are optional and left out until asked for.

Every step must pass the CLAUDE.md quality gates before it ships:
- `pnpm -r typecheck`
- `pnpm test`
- Player build under budget
- Player Playwright suite
- The studio e2e suites the change touches

Each step adds MCP tools alongside the UI (MCP-first), a help article update, and help screenshots where the UI changes. Each step is promoted to prod with a DB backup first.

## Phase A: small items (one release)

**Done 2026-12-17** (main@65df37a). A1 also made the course cover draw its logo at all (it never had), and A4's MCP option went on `upload_image_from_url`, where images arrive.

| # | Change | Where |
|---|---|---|
| A1 | **Cover logo size** S/M/L. `cover.logoSize: "S" \| "M" \| "L"` (default M); a size token in the cover CSS; Theme → Cover control; Rise import maps the theme's logo size. | `packages/schema/src/course.ts`, `packages/blocks` cover, studio Theme panel, `packages/import/src/rise.ts` |
| A2 | **Reset progress after updates, standard packages.** Exports stamp `tracking.packageVersion` (the course's published revision). `startState` treats a saved state from a different version like a live update: reset (or notify) according to a new `tracking.resetOnUpdate` checkbox in the standard-package dialog. The LMS keeps a completion it already recorded. | `apps/player/src/lms/tracker.ts`, `LmsExportDialog.tsx`, export builder, schema `Tracking` |
| A3 | **Share-link password.** `LivePackage.passwordHash` (share links only). Set, change or clear it in the share dialog. `/s/<token>` shows a password gate (reuse `ReviewGate`), a signed cookie per link, and the per-IP attempt limit used by login. MCP: `offer_course_by_link` / share-link options take `password`. | Prisma migration, `apps/studio/src/app/s/[token]`, share dialog, `mcp/server.ts`, `tests/share-links.e2e.mjs` |
| A4 | **Keep original image.** The upload dialog and the image library get "Optimise (WebP)" (default) or "Keep original". Original keeps the bytes and mime (PNG/JPEG/GIF/WebP/AVIF only; still validated by decoding, metadata stripped only when re-encoding). MCP `upload_media_from_url` gets `keep_original`. | `apps/studio/src/app/api/assets/route.ts`, image picker, asset-import |

## Phase B: format presets + block defaults (one feature: "the org's starting point")

**Done 2026-12-18.** Differences from the plan: presets live at Brand kits → Format presets (not Admin, which is owners-only, so editors can reach it when allowed); the formats are CourseForge's three (course, microlearning, deck: interactive video and scenarios are blocks here); block defaults cover variant + BlockStyle fields (CourseForge has no per-block text size, colour or letter spacing).

- **Model.** `OrgSettings.presets Json`: `{ [contentType]: Partial<CourseSettings> }` for course, microlearning, interactive-video, scenario and deck. Each entry is a pick of `theme`, `cover`, `navigation`, `lessonHeader`, `animateBlocks` and `blockDefaults`. `OrgSettings.presetEditors`: `"everyone" | "admins"` (Rise's "Manage format presets").
- **Applying.** `createCourse` deep-merges the preset for the type under the input. It applies to new content only, as in Rise; imports and duplicates keep their own settings. The brand still supplies colour, font and logo.
- **Block defaults.** `course.blockDefaults: { [blockType]: Partial<BlockStyle> & { variant?: string } }`: width, padding, surface/background, text size, colour, letter spacing.
  - The editor's add-block path seeds new blocks from it.
  - Theme → Block defaults edits it per block type, with "Apply to existing blocks of this type" as a single undoable change.
  - The org preset can carry block defaults too.
- **UI.**
  - Admin → Format presets: a tab per type. Each tab reuses the Theme panel's sections against a sample course preview, with Reset to defaults and Save, plus a Permissions tab.
  - Course Theme panel → Block defaults.
- **MCP.** `get_format_presets`, `update_format_preset`, `get_block_defaults`, `set_block_defaults` (with `apply_to_existing`).
- **Tests.** Unit tests for the merge, plus an e2e: set a preset, create a course, check its settings; set a block default, add a block, check its style.

## Phase C: knowledge-check analytics, then live deck checkpoints

- **C1. Answer reporting.**
  - Share-link and live-package launches post each submitted KC/quiz answer: `{ blockId | questionId, correct, value, attempt }`.
  - Generalise `SurveyResponse` into `AnswerEvent` rows, or add a sibling table. Anonymous per session, the same rules as surveys, and LTI only from a verified launch.
  - Batched and keepalive, so a learner's experience never waits on it.
- **C2. Analytics view.**
  - `/analytics/<link>` → Questions tab: per question, % correct on first try, attempts, and the most-picked wrong answer.
  - Sorted by most missed, with a link to the block in the editor.
  - MCP `get_question_results` lets an assistant write the "recommendations" Rise generates with AI.
- **C1–C2 done 2026-12-18.** Results live at the course's Question results page (`/courses/<id>/questions?link=<id>`) rather than a tab under `/analytics/<link>`; Analytics links to it per link.
- **C3. Deck checkpoints.**
  - A KC block in a training deck becomes a live checkpoint while presenting.
  - The presenter's screen shows a short code / QR for `/live/<code>`. Audience phones answer, and a bar chart fills in live (SSE from the studio).
  - Results are kept on `DeckPresentation`.
  - No accounts for the audience. Rate limited, and the session closes when presenting ends.

- **C3 done 2026-12-18.** Audience page is `/join` (code or QR); only a slide's own single/multiple-choice knowledge checks can be asked live (not bank draws or other kinds).

## Phase D: drag-and-drop media

- Dropping image, video or audio files on the lesson canvas *between* blocks shows an insertion line, then creates the matching block (image centred, video, audio) at that spot.
- Large files upload through the existing chunked uploader, with progress shown in the new block.
- Several files at once create several blocks. Dropping onto an existing media block still replaces its file.

- **D done 2026-12-18.** Drops between blocks make image/video/audio blocks (one undo step, progress on each block); one file onto a block of its kind replaces its file; big video (1 GB) and audio (300 MB) upload in chunks. **The gap plan is complete.**


## Order and size

A (about a day) → B (2–3 days) → C1–C2 (2 days) → C3 (2–3 days) → D (1 day). Each phase is its own commit and prod promotion, and the help articles are updated with each.
