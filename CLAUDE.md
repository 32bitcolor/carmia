# CourseForge: notes for Claude

Open-source Rise alternative: MCP-first, design-led, brand kits. Plan: `docs/research/rise-research-and-plan.md`. Specs: `docs/DESIGN-SPEC.md`, `docs/MOTION-SPEC.md`. Status: `docs/PHASE-0-REPORT.md`.

## Rules that must not be broken

1. **One renderer** (ADR 0001). A block exists in exactly two places: its schema in `packages/schema/src/blocks.ts` (plus its `BLOCK_CATALOG` entry) and its component in `packages/blocks`. Never write a second renderer for export.
2. **Tokens only.** Block CSS reads `--cf-*` variables. No hard-coded colours, sizes or durations. Anything visually distinct sits on a real surface (`data-surface="raised"` etc.), never a `color-mix` tint (ADR 0002).
3. **Contrast is solved, not hoped for.** Colour changes go through `packages/design`, and `pnpm test` must stay green.
4. **Motion** comes from `@courseforge/motion` (`Reveal`, `RevealItem`, tokens). Respect reduced motion. Animate only transform, opacity, filter and clip-path.
5. **Quality gates before adding blocks:** typecheck, unit tests, `npx playwright test` in `apps/player` (zero axe violations), and a screenshot review at 1440 and 390 in light and dark (`node tests/shoot.mjs <dir> <theme> <width> [dark]`).
6. Exported-player code (schema, design, motion, blocks, player) is MIT. Studio and server code is AGPL.

## Gotchas

- Playwright on this machine (Bazzite): if pages render with **no text or crash**, move `~/.cache/fontconfig/*.cache-*` aside (stale fontconfig cache).
- Chromium's IntersectionObserver ignores elements clipped to nothing, so `Reveal` observes its parent.
- Base resets use `:where(.cf-theme)` so they never beat component classes.
