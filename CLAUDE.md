# Carmia: notes for Claude

Open-source Rise alternative: MCP-first, design-led, brand kits. Plan: `docs/research/rise-research-and-plan.md`. Specs: `docs/DESIGN-SPEC.md`, `docs/MOTION-SPEC.md`. What's built: `README.md` and `docs/help`.

## Rules that must not be broken

1. **One renderer** (ADR 0001). How to add a block: `docs/DEVELOPING.md`. A block exists in exactly two places: its schema in `packages/schema/src/blocks.ts` (plus its `BLOCK_CATALOG` entry) and its component in `packages/blocks`. Never write a second renderer for export.
2. **Tokens only.** Block CSS reads `--cf-*` variables. No hard-coded colors, sizes or durations. Anything visually distinct sits on a real surface (`data-surface="raised"` etc.), never a `color-mix` tint (ADR 0002).
3. **Contrast is solved, not hoped for.** Color changes go through `packages/design`, and `pnpm test` must stay green.
4. **Motion** comes from `@carmia/motion` (`Reveal`, `RevealItem`, tokens). Respect reduced motion. Animate only transform, opacity, filter and clip-path.
5. **Quality gates before adding blocks:** `pnpm lint`, `pnpm -r typecheck`, `pnpm test`, the player build (fails over the 150 KB budget), and `npx playwright test` in `apps/player`: axe (0 violations), keyboard journeys, visual baselines, and 4×-throttled frame timing. `apps/studio/tests/ci/stack.sh` plus `run-e2e.mjs` run the studio's. Plus a human screenshot review at 1440 and 390 in light and dark (`node tests/shoot.mjs <dir> <theme> <width> [dark]`). Update visual baselines only deliberately.
6. Exported-player code (schema, design, motion, blocks, player) is MIT. Studio and server code is AGPL.

## Deploy

See `docs/DEPLOY.md`. `git push test main` ships to test (test.carmia.io); `deploy/promote.sh <sha>` ships to prod (web.carmia.io), after a database dump.

## Gotchas

- Playwright on this machine (Bazzite): if pages render with **no text or crash**, move `~/.cache/fontconfig/*.cache-*` aside (stale fontconfig cache).
- Chromium's IntersectionObserver ignores elements clipped to nothing, so `Reveal` observes its parent.
- Base resets use `:where(.cf-theme)` so they never beat component classes.
- Don't `pkill -f "vite --port …"` from a shell whose own command line contains the pattern; it kills the shell.
- nginx: never `add_header` inside a `location` (it drops the server-level security headers).
- Block sections carry class `cf-<type>`: never reuse that bare class on an inner element (it collided for video/gallery/stats/process). Also grep the stylesheet before naming a new class: `.cf-hotspot` already belonged to the labeled graphic's markers.
- A new block type's section class `cf-<type>` must not already exist in the stylesheet (`.cf-hero` was the image block's inner class; renamed `.cf-imghero`).
- Floating editor UI (Tiptap BubbleMenu) must render into `document.body` (`appendTo`): canvas blocks are stacking contexts that clip and cover it.
- After a Prisma schema change, restart `next dev`: the running server keeps the old client (`prisma.<newModel>` is undefined).
- The player's dev server on :5181 is reused by Playwright; after a schema change, kill it or tests see a stale course module.
- If `next dev` reloads every page in a loop ("HMR hash mismatch" on the HMR socket), stop it and `rm -rf apps/studio/.next`.
- Don't close a menu in a button's `onClick` when the button submits a form inside that menu: React unmounts the form before the submit. Close it from the form's action.
- `pkill -f <pattern>` also kills the shell whose command line contains the pattern; kill by PID.
- Help articles live in `docs/help/*.md` (front matter: title, summary, section = one of `TOPICS` in `apps/studio/src/lib/help.ts`, order within it); screenshots in `apps/studio/public/help/` from `node apps/studio/tests/help-screens.mjs` (local owner account) and `help-screens-hosted.mjs` (decks, block clipboard, reading order, languages, glossaries, suggestions; an editor account, so it also runs against test).
- The renderer's CSS resets live in `@layer cf-reset`; unlayered CSS beats Tailwind's layered utilities.
- Uploads bypass `proxy.ts` (it buffers bodies, 10 MB cap) and stream to disk; auth is checked in the route.
- Next route handlers can get separate module instances: put shared in-memory caches on `globalThis`.
