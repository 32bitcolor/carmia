# CourseForge

**The open-source course authoring platform that AI agents can drive.** Courses look art-directed by default, and you own everything.

> **Status: v1 release candidate.** Every feature in the plan is built: 34 blocks, nine question kinds, quizzes and question banks, branching scenarios, scrollytelling, interactive video and a free-form canvas; brand kits; real-time co-editing; review links; SCORM 1.2 / 2004, xAPI, cmi5, web and PDF exports, verified in SCORM Cloud, LearnUpon and Moodle; live LMS packages; translation (XLIFF 2.0, right-to-left); importers for Word, PowerPoint, PDF, Markdown and Rise 360; and an MCP server with an inline playable preview for AI assistants. The repository is private until launch.

**See it:** the demo course [*Meetings that matter*](https://courseforge.lanternbay.net/demo/tour/) · **Docs:** [the help centre](https://courseforge.lanternbay.net/help) (also built into every installation at `/help`)

## Install

On a Linux server with Docker (HTTPS is set up automatically for your domain):

```bash
curl -fsSL https://raw.githubusercontent.com/32bitcolor/courseforge/main/deploy/selfhost/install.sh | sudo bash -s -- --domain courses.example.com
```

Leave out `--domain` to run on the machine's address over plain HTTP. Run the same command again to upgrade. See [Self-hosting](docs/help/self-hosting.md) for options, backups and configuration.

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
| `docs/` | Help centre and docs (`docs/help`), design and motion specs, research and plan, ADRs | — |
| `deploy/selfhost` | The one-line installer, compose file and Caddy edge for self-hosting | — |
| `examples/` | The golden sample course (visual tests) and the showcase demo course | — |

Everything that ships inside an exported course is MIT, so exported courses carry no copyleft obligations into an LMS. The authoring studio and server are AGPL-3.0 (root `LICENSE`).

## Develop

```bash
pnpm install
pnpm dev              # player with the golden sample → http://localhost:5180/?review
pnpm test             # unit tests
pnpm -r typecheck
cd apps/player && npx playwright test   # axe accessibility gate (WCAG 2.2 AA)
```

Requires Node 24+ and pnpm 11.
