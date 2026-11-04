---
title: Architecture and contributing
summary: How CourseForge is put together, the rules that keep it consistent, and how to develop and test it.
section: Developers
order: 72
---

## How it fits together

| Part | What it is | Licence |
|---|---|---|
| `packages/schema` | The course document (Zod), block catalogue, labels, translation and XLIFF | MIT |
| `packages/design` | The theme engine: OKLCH palettes, a contrast solver, tokens to CSS | MIT |
| `packages/motion` | Motion personalities, entrances and the reduced-motion policy | MIT |
| `packages/blocks` | The one block renderer (React) and its styles | MIT |
| `packages/collab` | The course as a Yjs document, with validated edit operations | MIT |
| `packages/quality` | The course checker (accessibility, links, design) | MIT |
| `packages/brand` | Brand kits: model, importers and exporters | MIT |
| `packages/import` | Importers: Word, PowerPoint, PDF, Markdown, HTML and Rise 360 | MIT |
| `apps/player` | The learner runtime, used by previews and every export | MIT |
| `apps/studio` | The authoring app, MCP server, exports and help centre (Next.js) | AGPL-3.0 |
| `apps/collab` | Real-time collaboration (Hocuspocus) | AGPL-3.0 |
| `apps/renderer` | Headless Chromium for screenshots, PDFs and brand imports | AGPL-3.0 |

Everything that ships inside an exported course is MIT, so exports carry no copyleft obligations into an LMS. The studio and servers are AGPL-3.0.

A course is edited as a Yjs document: the editor, MCP tools and imports all apply the same validated operations, so people and assistants can work on a course at the same time. Exports, previews, the LMS packages and the inline AI preview all run the same player.

## The rules

1. **One renderer.** A block exists in exactly two places: its schema (in `packages/schema`, with its catalogue entry) and its component (in `packages/blocks`). There's never a second renderer for export or print.
2. **Tokens only.** Block styles read `--cf-*` variables: no hard-coded colours, sizes or durations. Distinct areas sit on real surfaces (`data-surface`), not tints.
3. **Contrast is solved, not hoped for.** Colour changes go through `packages/design`, whose tests must stay green.
4. **Motion** comes from `packages/motion`, respects reduced motion, and animates only transform, opacity, filter and clip-path.
5. **Quality gates:** typecheck, unit tests, the player's 150 KB first-load budget, and the player's Playwright suite (axe with zero violations, keyboard journeys, visual baselines, frame timing).

## Developing

You'll need Node 24+, pnpm 11, Docker (for PostgreSQL) and Playwright's Chromium.

```bash
pnpm install
pnpm dev                     # the player with the sample course at http://localhost:5180/?review
pnpm test                    # unit tests
pnpm -r typecheck
cd apps/player && npx playwright test
```

The studio, collaboration server and renderer run with `next dev` and two small Node servers; `docs/DEVELOPING.md` in the repository has the full setup, every end-to-end test (studio, MCP, LMS conformance, imports, translations, live packages, MCP Apps, Moodle) and how to add a block.

## Contributing

- Open an issue first for anything large, so we can agree on the approach.
- Keep changes within the rules above, and include tests: unit tests for logic, a Playwright journey for anything learners touch.
- Write user-facing text in plain English, in the voice of the help centre.
- Contributions to the MIT packages are MIT; contributions to the studio and servers are AGPL-3.0.
