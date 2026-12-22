<p><img src="docs/brand/carmia-lockup.svg" alt="Carmia" height="56"></p>

# Carmia

*Formerly CourseForge.*

**The open-source course authoring platform that AI agents can drive.** Build interactive, responsive e-learning courses, microlearning and live training decks with a block editor, or let Claude, ChatGPT or Codex build them for you. Courses look art-directed by default, they stay on brand, and you own everything.

<p align="center">
  <img src="docs/readme/player-cover.jpg" alt="The cover of the demo course 'Meetings that matter': a large serif title over a photo of a café table, a Start course button and the lessons grouped into sections." width="100%">
</p>

**Try it:** the demo course [*Meetings that matter*](https://web.carmia.io/demo/tour/) · **Docs:** [the help center](https://web.carmia.io/help) (also built into every installation at `/help`) · **Install:** [one command](#install)

> **Status: v2.0.0, open source.** Renamed from CourseForge in v2.0.0; existing installs, exports and LMS links keep working. Every feature in the plan is built and in production use, including single sign-on, SCIM provisioning and MCP gateways (set up and tested with JumpCloud). The code is public under MIT and AGPL-3.0 (see [Repository](#repository)). Issues and pull requests are welcome.

---

## Contents

- [Why Carmia](#why-carmia)
- [The learner experience](#the-learner-experience)
- [The editor](#the-editor)
- [Carmia Capture: screenshots that stay current](#carmia-capture-screenshots-that-stay-current)
- [Blocks](#blocks)
- [Questions, quizzes and scenarios](#questions-quizzes-and-scenarios)
- [Training decks](#training-decks)
- [Brand kits and the design system](#brand-kits-and-the-design-system)
- [AI assistants (MCP)](#ai-assistants-mcp)
- [Review, collaboration and quality](#review-collaboration-and-quality)
- [Publishing, sharing and results](#publishing-sharing-and-results)
- [Importing and translating](#importing-and-translating)
- [Organization and administration](#organization-and-administration)
- [Install](#install) · [Repository](#repository) · [Develop](#develop) · [Contributing](#contributing)

## Why Carmia

Block-based authoring tools like Articulate Rise are fast, but they're closed, expensive and hard to customize, and their AI can only draft outlines. Carmia is:

1. **Agent-native.** A full MCP server (more than 150 tools) means AI assistants can create, edit, style, brand, check and publish real courses, not just suggest text. Their edits appear live in the editor.
2. **Visually superior.** A token-driven design system, a contrast solver that makes unreadable color combinations impossible, and a motion system with per-block choreography.
3. **Brand-first.** Import a brand from a website, a design-token file or a Claude/ChatGPT design-skill package. Lock it, and every course stays on brand.
4. **Yours.** Self-hosted with one command. Standard exports (SCORM 1.2 and 2004, xAPI, cmi5, web, PDF), LTI 1.3, public share links, and an importer that brings your Rise 360 courses with you.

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
- **Copy and paste blocks.** Copy or cut blocks with Ctrl+C or Ctrl+X, then paste them into another lesson, another course, or a course open in another tab. Their question banks, glossary terms and footnotes come along. [More](docs/help/editor-basics.md#copy-and-paste-blocks)
- **Format presets and block defaults.** Decide how every new course, microlearning and deck starts (theme, cover, navigation), and how new blocks of each type look. Restyle a course's existing blocks in one step. [More](docs/help/format-presets.md)
- **Source content.** Attach reference files (policies, decks, transcripts) to a course, so your team and AI assistants build from them. [More](docs/help/source-content.md)
- **Media.** Upload images, video and audio (or drag files straight onto the lesson), pick from free stock photos, or use the shared image library with folders and labels. Every image needs alt text, unless you mark it decorative.
- **Screen capture** *(temporarily turned off while it's being fixed; `FEATURE_SCREEN_CAPTURE=1` turns it back on)*. Carmia can sign in to a web app in a headless browser and take product screenshots for you. Each one keeps its recipe, so a single click re-captures every screenshot when the app's UI changes. [More](docs/help/screen-capture.md)
- **Narration.** Add an audio track and a transcript to any block, or to individual tabs, steps and markers. [More](docs/help/narration.md)
- **Glossary and footnotes.** Link terms and add footnotes from the text toolbar. Learners see them inline and in a glossary panel.
- **Snapshots, undo and find-and-replace.** Save named versions and restore any of them; undo and redo cover every kind of edit; find and replace works across the whole course.

## Carmia Capture: screenshots that stay current

Software training is full of screenshots, and they go stale every release. **[Carmia Capture](https://chromewebstore.google.com/detail/carmia-capture/eiabknnkokgegkmfanjjmbjkmbgpkfii)** is a Chrome extension (it also works in Edge and Brave) that captures the screens of any web app as real web pages, not pictures, so they stay sharp at any size and you can change them without retaking them.

<p align="center">
  <img src="apps/studio/public/help/recapture-compare.png" alt="Comparing a recaptured screen: the old Users page on the left of a divider, the new one with an Invite user button and a Last sign-in column on the right, and 3 of 3 edits carried over." width="100%">
</p>

- **Capture as you click.** Start from a collection in Carmia and use the app as usual: every click captures the screen first. **Alt+Shift+C** captures an open menu without clicking. Captures wait for the page to finish loading. [More](docs/help/web-captures.md)
- **Edit without retaking.** Change any word, replace images, blur or redact private data, keep dates current, force hover states, and publish changes as versions you can restore. [More](docs/help/capture-editor.md)
- **Recapture when the app changes.** Take a screen (or a whole collection) again, and your edits carry over: Carmia finds each edited element on the new screen, and lists any it can't find rather than guessing. Compare the two with a before/after slider, then keep or discard the new one. [More](docs/help/web-captures.md#keep-screens-up-to-date-recapture)
- **Into your courses.** **Save as image** puts a screen, with its edits, into the image library at 2× resolution, linked back to its screen. [More](docs/help/web-captures.md#use-a-screen-in-a-course-save-as-image)
- **For AI assistants too.** Assistants can list and view captures, edit them, recapture them and save them as images through the MCP server, and drive the extension with Claude in Chrome.

## Blocks

36 blocks, each with several layouts. All of them are themeable, responsive and accessible:

| | |
|---|---|
| **Text** | Paragraph, statement, note, quote, list, table, cards, code snippet, math (LaTeX) |
| **Media** | Image (centered, full, hero, image-and-text, text-on-image, banner), gallery, video, audio, embed, attachment, stats, chart, before/after slider, scrollytelling |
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

The **canvas** block is a free-form slide: place text, images, shapes, lines, icons, buttons, audio and video anywhere, then add states, triggers, variables and a timeline for Storyline-style interactions. Start from a gallery of 86 layouts (comparisons, diagrams, conversations, personas, audio guides, presenter videos and more), and give each canvas its own tablet and phone layout. Set the **reading order** too, so screen readers and the Tab key follow the canvas in the order it makes sense, not just top to bottom. [More](docs/help/canvas.md)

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

## Training decks

A **training deck** is a course built as slides for presenting live: each block is a 16:9 slide, lessons are sections, and each block's notes are the speaker notes.

- **Edit slide by slide.** The slide editor shows one 16:9 slide at a time, as it will look when presented, with a strip of every slide in the section and resizable speaker notes underneath. Add, duplicate, reorder and delete slides from the bar or the keyboard.
- **Present** in full screen, with a presenter view in a second window (the current and next slide, your notes and a timer). Analytics records each time a deck was presented.
- **Ask the room.** Turn a multiple-choice knowledge check into a live question: the audience joins on their phones with a code or QR code, with no account, and the results fill in on screen.
- **Share** the deck as a PDF (one page per slide), a link or an LMS package. Import a PowerPoint as a deck. [More](docs/help/training-decks.md)

<table>
  <tr>
    <td width="50%"><img src="docs/readme/deck-slide.jpg" alt="A training deck slide while presenting: a photo of a café table beside the heading 'Fewer meetings, better ones', with slide controls along the bottom." width="100%"></td>
    <td width="50%"><img src="docs/readme/deck-presenter.jpg" alt="The presenter view: the current slide of statistics, the next slide, the speaker notes and a timer." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Presenting a slide</sub></td>
    <td align="center"><sub>Presenter view with notes</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="74%"><img src="docs/readme/deck-ask-the-room.jpg" alt="Ask the room on the shared screen: the live question with bars at 75%, 25% and 0%, a join address, a six-letter code, a QR code and four answers so far." width="100%"></td>
    <td width="26%"><img src="docs/readme/deck-phone.jpg" alt="The same question on a phone, answered with 'The outcome we want' and the message that the answer was sent." width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Ask the room, on the shared screen</sub></td>
    <td align="center"><sub>Answering on a phone</sub></td>
  </tr>
</table>

## Brand kits and the design system

A **theme** sets fonts, colors, shapes and motion. A **brand kit** is your organization's own theme. Import one from your website, a design-token or CSS/Tailwind file, or a design-skill package. Carmia finds the colors and fonts, flags anything it guessed, and shows a sample course in the real player as you adjust it. Lock a kit, and courses can't drift off brand.

<p align="center">
  <img src="apps/studio/public/help/brand-kits.png" alt="A brand kit imported from a website: its colors and accessibility check on the left, and a live preview of a sample course in that brand on the right." width="100%">
</p>

The contrast solver checks every text color against every surface, in light and dark mode. Pick any brand color, and the text stays readable (WCAG 2.2 AA). Motion personalities range from calm to lively, and per-block choreography makes entrances feel designed rather than generic.

## AI assistants (MCP)

Carmia has a full [Model Context Protocol](https://modelcontextprotocol.io) server at `/mcp`. Connect Claude, ChatGPT, Claude Code or Codex, and they can do anything an editor can:

- Create whole courses in one call, or refine them block by block. They can also import documents, apply brand kits, search for and place images, write narration, and validate courses and fix what the check finds.
- Render a lesson to see how it looks, and show you a **playable preview inline in the chat** (MCP Apps).
- Manage quizzes, banks, templates, snapshots, deck slides, review links and suggested wording, translations and glossaries, live LMS packages and screen captures. They can also copy blocks between courses and set a canvas's reading order.
- Edit Carmia Capture screens (text, images, blur and redaction, dates kept current), check and keep recaptures, and save screens as course images.

Assistants act as you, with your role and permissions. Their edits go through the same validation as the editor, and they appear live in any open editor, labeled with the assistant's name. Sign-in is OAuth 2.1 with dynamic client registration, or a personal token for scripts. Organizations can also put Carmia behind an MCP gateway such as JumpCloud's AI Gateway, so people connect once through their identity provider ([Setting up JumpCloud](docs/help/jumpcloud.md)). See [Using AI assistants](docs/help/ai-assistants.md) and the [tool reference](docs/help/mcp-reference.md).

<p align="center">
  <img src="apps/studio/public/help/connections.png" alt="The AI connections page, with setup steps for Claude.ai, ChatGPT, Claude Code and Codex." width="100%">
</p>

## Review, collaboration and quality

- **Real-time co-editing.** Several people (and assistants) can edit one course at once, with presence indicators. Built on Yjs.
- **Review links.** Share a link with anyone. Reviewers don't need an account. They view the course in the real player and leave comments pinned to blocks, which you resolve in the editor. The Review page collects open feedback across all your courses.
- **Review requests.** Invite named reviewers by email with a message and a due date, and track who is invited, reviewing, done or overdue. Reminders go out before the due date. [More](docs/help/preview-and-review.md)
- **Suggested wording.** Reviewers can propose new text for a block instead of describing it, with an optional reason. You apply it with one click, and only that text changes. This is especially handy for having a native speaker check a translation. [More](docs/help/preview-and-review.md#suggested-wording)
- **File review.** Share a PDF, image or video on its own, outside a course, and collect comments pinned to a page, a spot on an image or a moment in a video, across versions. [More](docs/help/file-review.md)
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

<p align="center">
  <img src="apps/studio/public/help/file-review.png" alt="File review: a meeting-planner PDF with a numbered comment pin on the page, and the open comments listed beside it." width="100%">
</p>

## Publishing, sharing and results

- **Exports:** SCORM 1.2, SCORM 2004, xAPI (Tin Can), cmi5, a standalone website (.zip), PDF, and the course's own JSON. These are verified in SCORM Cloud, LearnUpon and Moodle.
- **Live packages.** Upload a small package to your LMS once. After that, publish updates from Carmia, and learners get them without a re-upload and without losing their progress. You can see learner activity for each package, and turn a package off at any time.
- **LTI 1.3.** Connect Moodle, Canvas, Blackboard, Brightspace or another LMS once. Instructors then add courses straight from the LMS, with no package to upload, and grades go to the LMS gradebook. [More](docs/help/lti.md)
- **Share links.** Publish a course as a public web link with no LMS at all. Optionally ask learners for their name or email, protect the link with a password or an expiry date, and see who finished and how they scored. Learners are told what the link records and can opt out. [More](docs/help/share-links.md)
- **Question results.** See which knowledge checks and quiz questions learners miss, and the wrong answer they pick most, for live packages and share links alike. [More](docs/help/question-results.md)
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
- **Translate** a course with XLIFF 2.0, either through a translation agency's tools or with an AI assistant. Carmia tracks which translations are out of date, and the player supports right-to-left languages. [More](docs/help/translation.md)
- **Publish every language together.** One LMS package, website, share link, live package or LMS link can hold the original and its translations. Learners pick their language at launch and can switch any time without losing progress; the LMS sees one course with one score. [More](docs/help/multi-language-publishing.md)
- **Translation glossaries.** Keep product names and key terms consistent: your organization's approved translations go to translators in the XLIFF file and to AI assistants, and imported translations are checked against them. [More](docs/help/translation-glossaries.md)

<table>
  <tr>
    <td width="50%"><img src="apps/studio/public/help/import-dialog.png" alt="The import dialog." width="100%"></td>
    <td width="50%"><img src="apps/studio/public/help/translations.png" alt="The translations dialog listing a course's languages." width="100%"></td>
  </tr>
</table>

## Organization and administration

- **The course library**, with tabs for all courses, your courses, team folders, courses shared with you, starred shortcuts and deleted courses. It also has search, filters (by owner, status and type), sorting, and grid and list views.
- **Sharing.** New courses are private until you share them with people, teams or the whole organization. Sharing folders shares everything in them.
- **Roles.** Owner, editor and viewer (viewers preview and comment). Owners manage members, organization settings, AI access and the audit log.
- **Single sign-on and provisioning.** Sign people in with any OpenID Connect provider (JumpCloud, Okta, Entra ID), map identity-provider groups to roles, and let SCIM 2.0 create, update and suspend accounts. Password sign-in can be limited to owners. [More](docs/help/single-sign-on.md)
- **Notifications.** In-app, email and Slack notifications for review comments, finished reviews, courses shared with you and screenshot refreshes.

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

On any Linux server (4 GB of memory, x86-64), run:

```bash
curl -fsSL https://raw.githubusercontent.com/32bitcolor/carmia/main/deploy/selfhost/install.sh | sudo bash
```

It checks the machine (and installs Docker if you want), asks whether to serve a domain with automatic HTTPS or the machine's own address, checks DNS and ports, starts Carmia and offers nightly backups. Then it prints a setup link. Open it to create your owner account and walk through four short steps: your organization and brand, email, your team, and a sample course or an AI assistant.

Afterwards, `sudo carmia status`, `carmia upgrade`, `carmia backup` and `carmia doctor` cover everyday running. See [Self-hosting](docs/help/self-hosting.md) for scripted installs, email, backups and configuration.

## Repository

| Path | What | License |
|---|---|---|
| `packages/schema` | Course document model (Zod → JSON Schema), block catalog | MIT |
| `packages/design` | Theme engine: OKLCH palettes, contrast solver, tokens → CSS | MIT |
| `packages/motion` | Motion personalities, entrances, reduced-motion policy | MIT |
| `packages/blocks` | The one block renderer (React) + styles | MIT |
| `packages/import` | Importers: Word, PowerPoint, PDF, Markdown, HTML and Rise 360 exports → Carmia courses | MIT |
| `packages/brand` | Brand kits: model, importers (website, tokens, CSS/Tailwind, skill packages), exporters | MIT |
| `packages/quality` | Course validator (accessibility, links, design heuristics) | MIT |
| `apps/player` | Learner runtime (used by preview and all exports) | MIT |
| `packages/collab` | The course as a Yjs document + validated edit operations | MIT |
| `apps/studio` | Authoring app (Next.js) | AGPL-3.0 |
| `apps/collab` | Real-time collaboration server (Hocuspocus) | AGPL-3.0 |
| `apps/renderer` | Headless Chromium: lesson screenshots, screen capture and brand scraping | AGPL-3.0 |
| `docs/` | Help center and docs (`docs/help`), design and motion specs, research and plan, ADRs | — |
| `deploy/selfhost` | The one-line installer, the `carmia` command, compose file and Caddy edge for self-hosting | — |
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

Studio screenshots in this README come from `node apps/studio/tests/help-screens.mjs` (the same ones the help center uses). The player screenshots are of the public demo course (`node apps/studio/tests/readme-shots.mjs docs/readme`), and the Training Deck ones come from a sample deck on a local stack (`node apps/studio/tests/readme-deck-shots.mjs docs/readme`).

## Contributing

Bug reports, feature requests and pull requests are welcome on [GitHub](https://github.com/32bitcolor/carmia/issues). For a change bigger than a fix, open an issue first so we can agree on the approach. [Developing](docs/DEVELOPING.md) covers the quality gates a pull request has to pass.
