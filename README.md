# CourseForge

**The open-source course authoring platform that AI agents can drive.** Courses look art-directed by default, and you own everything.

> Status: **Phase 4 complete**: editor, player and collaboration (Phase 1); the MCP server with OAuth (Phase 2); brand kits (Phase 3); 28 blocks, quizzes and question banks, SCORM 1.2 / SCORM 2004 / xAPI / cmi5 / PDF export, and review links with comments (Phase 4). Private until v1. See [`docs/PHASE-4-REPORT.md`](docs/PHASE-4-REPORT.md), [`docs/MCP.md`](docs/MCP.md) and [`docs/DEVELOPING.md`](docs/DEVELOPING.md).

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
| `packages/import` | Importers: Word, PowerPoint, PDF, Markdown, HTML and Rise 360 exports → CourseForge courses | MIT |
| `packages/brand` | Brand kits: model, importers (website, tokens, CSS/Tailwind, skill packages), exporters | MIT |
| `packages/quality` | Course validator (accessibility, links, design heuristics) | MIT |
| `apps/player` | Learner runtime (used by preview and all exports) | MIT |
| `packages/collab` | The course as a Yjs document + validated edit operations | MIT |
| `apps/studio` | Authoring app (Next.js) | AGPL-3.0 |
| `apps/collab` | Real-time collaboration server (Hocuspocus) | AGPL-3.0 |
| `apps/renderer` | Headless Chromium: lesson screenshots and brand scraping | AGPL-3.0 |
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
