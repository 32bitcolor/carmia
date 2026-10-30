# Phase 0 report

*2026-10-29*

## Exit criteria

| Criterion | Status |
|---|---|
| Name and licence decided | ✅ CourseForge. AGPL-3.0 studio; MIT schema, design, motion, blocks, rise-import and player |
| Design + motion spec | ✅ `docs/DESIGN-SPEC.md`, `docs/MOTION-SPEC.md` (v0.1, awaiting your sign-off) |
| Monorepo | ✅ pnpm workspaces, TypeScript 7, Vite 8, Vitest 5, Playwright |
| Schema package | ✅ `@courseforge/schema`: Zod 4 course document, 14 block types with 2–5 variants each, block catalogue, JSON Schema generator |
| Theme engine prototype | ✅ `@courseforge/design`: OKLCH palettes, contrast solver, 6 surfaces, light/dark, fluid type, 4 starter themes, CSS emitter |
| Rise-import feasibility spike | ✅ Feasible. Converter built; 88% of a real export converted (`docs/spikes/rise-import.md`) |
| 3 golden-sample lessons rendered, judged "better than Rise" | ✅ Rendered. **The "better than Rise" verdict is yours to make**: see below |

## What exists

- **`@courseforge/schema`.** The single source of truth. 14 blocks: text, statement, note, quote, list, image, divider, continue, accordion, tabs, flashcards, process, stats, knowledge-check. Variant is always a layout, so switching it is lossless. `BLOCK_CATALOG` carries "use when" guidance written for AI agents.
- **`@courseforge/design`.**
  - Any brand colour produces a full token set.
  - The contrast solver moves lightness only. It is property-tested across **96 brand colours × 4 themes × 2 modes × 6 surfaces**: every text, accent, focus and fill pair meets WCAG AA.
- **`@courseforge/motion`.**
  - 4 personalities and 9 entrance types, with stagger capped at 600ms.
  - Entrances queue in document order.
  - Count-ups, springs, and full reduced-motion handling: the OS setting plus the learner's own toggle.
- **`@courseforge/blocks`.** One React renderer per block, used everywhere: the "no second implementation" rule from the plan.
  - Continue gating, completion tracking, a rich-text sanitiser.
  - WAI-ARIA patterns for accordion, tabs and radio groups.
- **`@courseforge/rise-import`.** Extracts and converts Rise exports, with a report of anything skipped.
- **`apps/player`** includes:
  - a cover page and sidebar with progress rings
  - lesson headers in three styles, a scroll-progress bar, and View Transitions between lessons
  - a next-lesson card, learner dark mode and reduce-motion toggles
  - `?review` theme switcher and `?src=` course loader
- **Golden sample** (`examples/golden/the-art-of-feedback.json`): 3 lessons and 29 blocks, with Unsplash-licensed photos credited in `apps/player/public/golden/CREDITS.txt`.

## Verification

- `pnpm test`: 19 unit tests pass (contrast contract, solver, Rise extraction/conversion).
- `pnpm -r typecheck`: clean.
- `npx playwright test` (in `apps/player`): **32 of 32 axe runs pass with zero WCAG 2.2 AA violations** (4 themes × light/dark × cover + 3 lessons). The suite caught real bugs, all now fixed:
  - "Up next" contrast
  - stat `aria-label` on a `<p>`
  - flashcard accessible names
  - accent text on ad-hoc tinted cards. This led to the rule that every card sits on a real surface.
- Screenshot review at 1440px and 390px, all themes, light and dark. That review caught and fixed:
  - base resets overriding button text colour
  - Chromium's IntersectionObserver never firing for clip-path "reveal" entrances
  - OKLCH hue drift turning success/danger backgrounds cyan and pink
  - grid auto-margin shrinking full-bleed quotes
  - band padding, statement alignment, and mobile stats

## Known gaps (carried into Phase 1)

- **Player bundle is 190 KB gzipped, over the 150 KB budget.** Likely fixes: drop Zod from the exported player (validate at export time instead) and code-split rarely used blocks.
- **Not yet built:**
  - visual-regression snapshots (Playwright `toHaveScreenshot`)
  - the 60fps throttled-CPU motion trace
  - scripted keyboard-path tests. Everything is keyboard-operable by construction, but there's no automated check yet.
- The lesson footer ("Up next") shows while later segments are still behind a Continue gate.
- The `full-bleed`, `card` and `minimal` cover layouts have CSS but haven't been reviewed in screenshots.
- Rise import gaps are listed in the spike doc.

## Try it

```bash
cd ~/courseforge && pnpm install
pnpm dev                               # http://localhost:5180/
# http://localhost:5180/?review        live theme switcher (preset, mode, motion, brand colour)
# http://localhost:5180/?theme=nocturne
```
