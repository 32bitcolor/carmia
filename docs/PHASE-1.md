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

## Next: step 2, studio shell

Next.js app (AGPL) with Postgres, sign-in, course list, and Yjs-backed course documents. Then step 3 (WYSIWYG editing on the real renderer) and step 4 (12 core blocks hardened for editing).
