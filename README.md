# CourseForge

**The open-source course authoring platform that AI agents can drive.** Courses look art-directed by default, and you own everything.

> Status: **Phase 0 (foundations)**. Private until v1. See [`docs/PHASE-0-REPORT.md`](docs/PHASE-0-REPORT.md).

## Why

Block-based authoring tools like Articulate Rise are fast, but they're closed, expensive, hard to customise, and their AI can only draft outlines. CourseForge aims to be:

1. **Agent-native.** A full MCP server, so Claude, ChatGPT and other agents can create, edit, style, brand, check and publish real courses.
2. **Visually superior.** A token-driven design system, a contrast solver that makes unreadable combinations impossible, and a motion system with per-block choreography.
3. **Brand-first.** Import a brand from a website, a design-token file, or a Claude/ChatGPT design-skill package.
4. **Yours.** Self-hosted, with standard exports (SCORM, xAPI, cmi5, web, PDF) and a Rise-compatible importer.

## Repository

| Path | What | Licence |
|---|---|---|
| `packages/schema` | Course document model (Zod → JSON Schema), block catalogue | MIT |
| `packages/design` | Theme engine: OKLCH palettes, contrast solver, tokens → CSS | MIT |
| `packages/motion` | Motion personalities, entrances, reduced-motion policy | MIT |
| `packages/blocks` | The one block renderer (React) + styles | MIT |
| `packages/rise-import` | Rise 360 export → CourseForge converter | MIT |
| `apps/player` | Learner runtime (used by preview and all exports) | MIT |
| `apps/studio` | Authoring app (Phase 1) | AGPL-3.0 |
| `docs/` | Design spec, motion spec, research and plan, ADRs, spikes | — |

Everything that ships inside an exported course is MIT, so exported courses carry no copyleft obligations into an LMS. The authoring studio and server are AGPL-3.0 (root `LICENSE`).

## Develop

```bash
pnpm install
pnpm dev              # player with the golden sample → http://localhost:5180/?review
pnpm test             # unit tests (contrast contract, Rise import)
pnpm -r typecheck
cd apps/player && npx playwright test   # axe accessibility gate (WCAG 2.2 AA)
```

Requires Node 24+ and pnpm 11.
