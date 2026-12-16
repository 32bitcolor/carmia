# CourseForge

**The open-source course authoring platform that AI agents can drive.** Build interactive, responsive e-learning courses with a block editor, or let Claude, ChatGPT or Codex build them for you. Courses look art-directed by default, they stay on brand, and you own everything.

<p align="center">
  <img src="docs/readme/player-cover.jpg" alt="The cover of the demo course 'Meetings that matter': a large serif title over a photo of a café table, a Start course button and the lessons grouped into sections." width="100%">
</p>

**Try it:** the demo course [*Meetings that matter*](https://courseforge.lanternbay.net/demo/tour/) · **Docs:** [the help centre](https://courseforge.lanternbay.net/help) (also built into every installation at `/help`) · **Install:** [one command](#install)

> **Status: v1 release candidate, open source.** Every feature in the plan is built and in production use. The code is public under MIT and AGPL-3.0 (see [Repository](#repository)). Issues and pull requests are welcome.

---

## Contents

- [Why CourseForge](#why-courseforge)
- [The learner experience](#the-learner-experience)
- [The editor](#the-editor)
- [Blocks](#blocks)
- [Questions, quizzes and scenarios](#questions-quizzes-and-scenarios)
- [Brand kits and the design system](#brand-kits-and-the-design-system)
- [AI assistants (MCP)](#ai-assistants-mcp)
- [Review, collaboration and quality](#review-collaboration-and-quality)
- [Publishing to your LMS](#publishing-to-your-lms)
- [Importing and translating](#importing-and-translating)
- [Organisation and administration](#organisation-and-administration)
- [Install](#install) · [Repository](#repository) · [Develop](#develop) · [Contributing](#contributing)

## Why CourseForge

Block-based authoring tools like Articulate Rise are fast, but they're closed, expensive and hard to customise, and their AI can only draft outlines. CourseForge is:

1. **Agent-native.** A full MCP server (nearly 100 tools) means AI assistants can create, edit, style, brand, check and publish real courses, not just suggest text. Their edits appear live in the editor.
2. **Visually superior.** A token-driven design system, a contrast solver that makes unreadable colour combinations impossible, and a motion system with per-block choreography.
3. **Brand-first.** Import a brand from a website, a design-token file or a Claude/ChatGPT design-skill package. Lock it, and every course stays on brand.
4. **Yours.** Self-hosted with one command. Standard exports (SCORM 1.2 and 2004, xAPI, cmi5, web, PDF), and an importer that brings your Rise 360 courses with you.

## The learner experience

Every course plays in one fast, accessible player (under 150 KB). The same player powers the editor preview, review links, web exports and every LMS package, so what you build is exactly what learners get.

<p align="center">
  <img src="docs/readme/player-lesson.jpg" alt="A lesson in the player: the course outline with progress on the left, and on the right three statistic cards about what a meeting costs and a column chart." width="100%">
</p>

- **Responsive.** Course and lesson layouts adapt from a wide desktop down to a phone. Learners can search the course, open a glossary, and switch to dark mode or reduced motion themselves.
- **Accessible.** WCAG 2.2 AA is a release gate, not an aspiration: automated axe checks report zero violations, keyboard journeys are tested, text contrast is solved on every surface, and every animation respects reduced motion.
- **Tracked.** Completion, progress, scores and resume work the same way in every export format.

<table>
  <tr>
    <td width="64%"><img src="docs/readme/player-dark.jpg" alt="The player in dark mode, showing icon cards and a tabs block with a photo." width="100%"></td>
    <td width="18%"><img src="docs/readme/player-phone-cover.jpg" alt="The course cover on a phone." width="100%"></td>
    <td width="18%"><img src="docs/readme/player-phone-lesson.jpg" alt="A lesson on a phone, opening with a photo and a large heading." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Dark mode, chosen by the learner</sub></td>
    <td align="center" colspan="2"><sub>The same course on a phone</sub></td>
  </tr>
</table>

## The editor

A lesson is a vertical stack of blocks that you edit in place, on the real rendered page. There's no separate form view and no preview lag.

<p align="center">
  <img src="apps/studio/public/help/editor.png" alt="The course editor: lessons on the left, a hero image block being edited in the middle with a floating toolbar, and the block's layout and content settings on the right." width="100%">
</p>

- **Edit in place.** Type straight into headings and text. Each block has a floating toolbar (move, duplicate, link, save as template, delete) and a settings panel with its layouts and options.
- **Lessons and sections.** Drag to reorder lessons, group them into sections, and add lessons from templates. A [microlearning](docs/help/microlearning.md) is a single focused page, with no cover or menu.
- **Templates.** Save any block, or a whole lesson, as a template for your team. Insert it anywhere.
- **Media.** Upload images, video and audio, pick from free stock photos, or use the shared image library with folders and labels. Every image needs alt text, unless you mark it decorative.
- **Screen capture.** CourseForge can sign in to a web app in a headless browser and take product screenshots for you. Each one keeps its recipe, so a single click re-captures every screenshot when the app's UI changes. [More](docs/help/screen-capture.md)
- **Narration.** Add an audio track and a transcript to any block, or to individual tabs, steps and markers. [More](docs/help/narration.md)
- **Glossary and footnotes.** Link terms and add footnotes from the text toolbar. Learners see them inline and in a glossary panel.
- **Snapshots, undo and find-and-replace.** Save named versions and restore any of them; undo and redo cover every kind of edit; find and replace works across the whole course.

## Blocks

36 blocks, each with several layouts. All of them are themeable, responsive and accessible:

| | |
|---|---|
| **Text** | Paragraph, statement, note, quote, list, table, cards, code snippet, math (LaTeX) |
| **Media** | Image (centred, full, hero, image-and-text, text-on-image, banner), gallery, video, audio, embed, attachment, stats, chart, before/after slider, scrollytelling |
| **Interactive** | Accordion, tabs, flashcards, process and timeline, labeled graphic, buttons, interactive video, branching scenario, free-form canvas, survey, code block, Storyline embed |
| **Assessment** | Knowledge checks (any question type), sorting activity, and full quizzes |
| **Structure** | Hero, divider, continue gates (optionally requiring a correct answer) |

<table>
  <tr>
    <td width="50%"><img src="docs/readme/block-labeled-graphic.jpg" alt="A labeled graphic: a meeting room photo with five numbered markers, one opened to explain the clock." width="100%"></td>
    <td width="50%"><img src="docs/readme/block-before-after.jpg" alt="A before/after slider comparing a vague meeting invitation with a well-planned one." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Labeled graphic</sub></td>
    <td align="center"><sub>Before/after slider</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/block-knowledge-check.jpg" alt="A knowledge check answered correctly, with the feedback 'That's right'." width="100%"></td>
    <td width="50%"><img src="docs/readme/block-process.jpg" alt="A four-step process: set the outcome, build the agenda, invite with purpose, share the pre-read." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Knowledge check with feedback</sub></td>
    <td align="center"><sub>Process</sub></td>
  </tr>
</table>

The **canvas** block is a free-form slide: place text, images, shapes, lines, icons, buttons, audio and video anywhere, then add states, triggers, variables and a timeline for Storyline-style interactions. It reflows on small screens.

<p align="center">
  <img src="apps/studio/public/help/canvas-editor.png" alt="The canvas editor: a layers list, a three-step diagram on a grid, and element, trigger and canvas settings." width="100%">
</p>

## Questions, quizzes and scenarios

- **Nine question types:** single choice, multiple choice, fill-in, matching, ordering, hotspot, numeric, rating and reflection.
- **Quizzes** have a pass mark, attempt limits, timers, random draws from question banks, and per-answer feedback. A shared **question library** lets teams reuse banks across courses.
- **Surveys** collect opinions without scoring, and you can see the results in the studio.
- **Branching scenarios** are conversations with a cast of characters, their emotions, variables and multiple endings. You build them on a visual map.

<table>
  <tr>
    <td width="50%"><img src="apps/studio/public/help/quiz-editor.png" alt="The quiz editor: a hotspot question open, the nine question types, and quiz settings such as passing score and attempts." width="100%"></td>
    <td width="50%"><img src="apps/studio/public/help/scenario-map.png" alt="The scenario map: an opening scene, a decision node and good and bad endings connected by arrows." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Quiz editor</sub></td>
    <td align="center"><sub>Scenario map</sub></td>
  </tr>
</table>

## Brand kits and the design system

A **theme** sets fonts, colours, shapes and motion. A **brand kit** is your organisation's own theme. Import one from your website, a design-token or CSS/Tailwind file, or a design-skill package. CourseForge finds the colours and fonts, flags anything it guessed, and shows a sample course in the real player as you adjust it. Lock a kit, and courses can't drift off brand.

<p align="center">
  <img src="apps/studio/public/help/brand-kits.png" alt="A brand kit imported from a website: its colours and accessibility check on the left, and a live preview of a sample course in that brand on the right." width="100%">
</p>

The contrast solver checks every text colour against every surface, in light and dark mode. Pick any brand colour, and the text stays readable (WCAG 2.2 AA). Motion personalities range from calm to lively, and per-block choreography makes entrances feel designed rather than generic.

## AI assistants (MCP)

CourseForge has a full [Model Context Protocol](https://modelcontextprotocol.io) server at `/mcp`. Connect Claude, ChatGPT, Claude Code or Codex, and they can do anything an editor can:

- Create whole courses in one call, or refine them block by block. They can also import documents, apply brand kits, search for and place images, write narration, and validate courses and fix what the check finds.
- Render a lesson to see how it looks, and show you a **playable preview inline in the chat** (MCP Apps).
- Manage quizzes, banks, templates, snapshots, review links, translations, live LMS packages and screen captures.

Assistants act as you, with your role and permissions. Their edits go through the same validation as the editor, and they appear live in any open editor, labelled with the assistant's name. Sign-in is OAuth 2.1 with dynamic client registration, or a personal token for scripts. See [Using AI assistants](docs/help/ai-assistants.md) and the [tool reference](docs/help/mcp-reference.md).

<p align="center">
  <img src="apps/studio/public/help/connections.png" alt="The AI connections page, with setup steps for Claude.ai, ChatGPT, Claude Code and Codex." width="100%">
</p>

## Review, collaboration and quality

- **Real-time co-editing.** Several people (and assistants) can edit one course at once, with presence indicators. Built on Yjs.
- **Review links.** Share a link with anyone. Reviewers don't need an account. They view the course in the real player and leave comments pinned to blocks, which you resolve in the editor. The Review page collects open feedback across all your courses.
- **Check.** One click validates the whole course: accessibility (alt text, contrast, headings), broken links, empty blocks and design heuristics. AI assistants run the same check.

<table>
  <tr>
    <td width="50%"><img src="apps/studio/public/help/check-panel.png" alt="The Check panel listing issues in a course." width="100%"></td>
    <td width="50%"><img src="apps/studio/public/help/review-dialog.png" alt="The review link dialog." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Course check</sub></td>
    <td align="center"><sub>Review links</sub></td>
  </tr>
</table>

## Publishing to your LMS

- **Exports:** SCORM 1.2, SCORM 2004, xAPI (Tin Can), cmi5, a standalone website (.zip), PDF, and the course's own JSON. These are verified in SCORM Cloud, LearnUpon and Moodle.
- **Live packages.** Upload a small package to your LMS once. After that, publish updates from CourseForge, and learners get them without a re-upload and without losing their progress. You can see learner activity for each package, and turn a package off at any time.
- **Storyline.** Embed Articulate Storyline publishes as blocks, and track completion from a Storyline trigger.

<table>
  <tr>
    <td width="50%"><img src="apps/studio/public/help/lms-dialog.png" alt="The LMS export dialog with SCORM, xAPI and cmi5 options and tracking settings." width="100%"></td>
    <td width="50%"><img src="apps/studio/public/help/live-packages.png" alt="The live packages dialog." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>LMS export and tracking</sub></td>
    <td align="center"><sub>Live packages</sub></td>
  </tr>
</table>

## Importing and translating

- **Import** Word, PowerPoint, PDF, Markdown and HTML documents, or a **Rise 360 export**. Upload any Rise export format (web, SCORM, xAPI or cmi5) as it is: lessons, blocks and quizzes come across. [More](docs/help/importing.md)
- **Translate** a course with XLIFF 2.0, either through a translation agency's tools or with an AI assistant. CourseForge tracks which translations are out of date, and the player supports right-to-left languages. [More](docs/help/translation.md)

<table>
  <tr>
    <td width="50%"><img src="apps/studio/public/help/import-dialog.png" alt="The import dialog." width="100%"></td>
    <td width="50%"><img src="apps/studio/public/help/translations.png" alt="The translations dialog listing a course's languages." width="100%"></td>
  </tr>
</table>

## Organisation and administration

- **The course library**, with tabs for all courses, your courses, team folders, courses shared with you, starred shortcuts and deleted courses. It also has search, filters (by owner, status and type), sorting, and grid and list views.
- **Sharing.** New courses are private until you share them with people, teams or the whole organisation. Sharing folders shares everything in them.
- **Roles.** Owner, editor and viewer (viewers preview and comment). Owners manage members, organisation settings, AI access and the audit log.
- **Sign in with Tavoro**, for teams that also use [Tavoro](docs/TAVORO.md), the companion instructional-design workbench (single sign-on, course links, storyboard to course).

<table>
  <tr>
    <td width="50%"><img src="apps/studio/public/help/library-folders.png" alt="The course library with team folders." width="100%"></td>
    <td width="50%"><img src="apps/studio/public/help/admin-members.png" alt="The admin members page." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Library and folders</sub></td>
    <td align="center"><sub>Members and roles</sub></td>
  </tr>
</table>

## Install

On a Linux server with Docker (HTTPS is set up automatically for your domain):

```bash
curl -fsSL https://raw.githubusercontent.com/32bitcolor/courseforge/main/deploy/selfhost/install.sh | sudo bash -s -- --domain courses.example.com
```

Leave out `--domain` to run on the machine's address over plain HTTP. Run the same command again to upgrade. See [Self-hosting](docs/help/self-hosting.md) for options, backups and configuration.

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
| `apps/renderer` | Headless Chromium: lesson screenshots, screen capture and brand scraping | AGPL-3.0 |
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

Requires Node 24+ and pnpm 11. See [Developing](docs/DEVELOPING.md) for adding blocks and the quality gates, and [Architecture](docs/help/architecture.md) for how the pieces fit together. `node apps/studio/tests/perf.bench.mjs` benchmarks the server and editor against a production build.

Studio screenshots in this README come from `node apps/studio/tests/help-screens.mjs` (the same ones the help centre uses). The player screenshots are of the public demo course (`node apps/studio/tests/readme-shots.mjs docs/readme`).

## Contributing

Bug reports, feature requests and pull requests are welcome on [GitHub](https://github.com/32bitcolor/courseforge/issues). For a change bigger than a fix, open an issue first so we can agree on the approach. [Developing](docs/DEVELOPING.md) covers the quality gates a pull request has to pass.
