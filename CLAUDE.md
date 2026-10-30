# CourseForge: notes for Claude

Open-source Rise alternative: MCP-first, design-led, brand kits. Plan: `docs/research/rise-research-and-plan.md`. Specs: `docs/DESIGN-SPEC.md`, `docs/MOTION-SPEC.md`. Status: `docs/PHASE-0-REPORT.md`.

## Rules that must not be broken

1. **One renderer** (ADR 0001). How to add a block: `docs/DEVELOPING.md`. A block exists in exactly two places: its schema in `packages/schema/src/blocks.ts` (plus its `BLOCK_CATALOG` entry) and its component in `packages/blocks`. Never write a second renderer for export.
2. **Tokens only.** Block CSS reads `--cf-*` variables. No hard-coded colours, sizes or durations. Anything visually distinct sits on a real surface (`data-surface="raised"` etc.), never a `color-mix` tint (ADR 0002).
3. **Contrast is solved, not hoped for.** Colour changes go through `packages/design`, and `pnpm test` must stay green.
4. **Motion** comes from `@courseforge/motion` (`Reveal`, `RevealItem`, tokens). Respect reduced motion. Animate only transform, opacity, filter and clip-path.
5. **Quality gates before adding blocks:** `pnpm -r typecheck`, `pnpm test`, the player build (fails over the 150 KB budget), and `npx playwright test` in `apps/player`: axe (0 violations), keyboard journeys, visual baselines, and 4×-throttled frame timing. Plus a human screenshot review at 1440 and 390 in light and dark (`node tests/shoot.mjs <dir> <theme> <width> [dark]`). Update visual baselines only deliberately.
6. Exported-player code (schema, design, motion, blocks, player) is MIT. Studio and server code is AGPL.

## Deploy

See `docs/DEPLOY.md`. `git push dev main` ships to dev (10.0.1.38); `deploy/promote.sh` ships to prod (10.0.1.39).

## Gotchas

- Playwright on this machine (Bazzite): if pages render with **no text or crash**, move `~/.cache/fontconfig/*.cache-*` aside (stale fontconfig cache).
- Chromium's IntersectionObserver ignores elements clipped to nothing, so `Reveal` observes its parent.
- Base resets use `:where(.cf-theme)` so they never beat component classes.
- Don't `pkill -f "vite --port …"` from a shell whose own command line contains the pattern; it kills the shell.
- nginx: never `add_header` inside a `location` (it drops the server-level security headers).
- Block sections carry class `cf-<type>`: never reuse that bare class on an inner element (it collided for video/gallery/stats/process). Also grep the stylesheet before naming a new class: `.cf-hotspot` already belonged to the labeled graphic's markers.
- The renderer's CSS resets live in `@layer cf-reset`; unlayered CSS beats Tailwind's layered utilities.
- Uploads bypass `proxy.ts` (it buffers bodies, 10 MB cap) and stream to disk; auth is checked in the route.
- Next route handlers can get separate module instances: put shared in-memory caches on `globalThis`.
