# Rise parity: specs for the items not built in the December pass (2026-12-06)

These are the 📝 rows of `rise-gap-analysis-2026-12.md`. Each one needs an owner decision, an outside account,
or more editor work than one pass allowed. Every spec follows the project rules: one renderer, tokens only,
contrast solved, and the quality gates in `CLAUDE.md`.

## B10: Scenario start card and "chat" style

**Rise:** the scenario block has a customisable start card (title, image, Start button), and a full-screen
style where a character photo sits beside chat-bubble dialogue.

**Proposal**
- Schema (`ScenarioBlock`): `intro?: { heading, body, image?: Media, startLabel }`, and a `chat` variant
  (`variants: ["default", "chat"]`).
- Renderer: when `intro` is set, the scenario opens on a card (the same surface as the cover of the current
  scene) with a real button that moves focus to the first line of dialogue. `chat` lays out the character
  image (from the cast) in a column, with dialogue as alternating bubbles (the learner's choices right-aligned),
  using `raised` and `brand-tint` surfaces. Reduced motion: no typing animation.
- Importer: Rise's scenario `startCard` maps to `intro`.
- Tests: an axe pass on both variants, a keyboard journey through the start card, and visual baselines at 1440 and 390.
- **Size:** about 1 day.

## C6: Responsive canvas containers (per-device layout)

**Rise:** custom blocks are built from rows and columns that reflow, with tablet and phone tweaks.

**Today:** elements have one `%` frame, and on phones the canvas either *stacks* in reading order or *scales*.
Stack mode now also drops decorative lines and turns drawn outlines into plain boxes.

**Proposal**
- Schema: `frames?: { tablet?: CanvasFrame; phone?: CanvasFrame }` on each element, plus a per-canvas
  `aspect` for each breakpoint (`aspects?: { tablet?, phone? }`). The default stays `frame` (desktop).
- Renderer: a container query picks the frame set (`@container (max-width: 640px)` → phone). Elements with no
  phone frame fall back to today's stack/scale behaviour, so existing canvases don't change.
- Editor: a **Desktop / Tablet / Phone** switch above the stage. Editing in Tablet or Phone writes that
  breakpoint's frame (copied from desktop on first edit), with a **Reset to desktop** button per element.
  The stage previews at 768 and 390 widths.
- Checks: warn when an element is off-stage in any breakpoint.
- **Size:** 2–3 days. It's the largest editor change on this list, and needs the canvas e2e extended for
  each breakpoint.

## W7: Insert a lesson from a template (✅ built 2026-12-06)

**Rise:** "Add lesson → From template" offers prebuilt lessons.

**Proposal:** reuse block templates. In the lesson list, **Add lesson → From template** opens the Templates
picker; choosing one creates a lesson titled with the template's name, holding its blocks (via
`instantiate()`, so ids are fresh). Add three built-in lesson templates: *Introduction* (hero, objectives
list, continue), *Practice* (scenario, knowledge check), *Summary* (statement, checklist, button). MCP:
`add_lesson` takes an optional `template_id`. **Size:** half a day.

**AI drafting** (Rise's "Generate lesson / quiz", "Course summary", "Magic import") stays MCP-first by design:
Claude or ChatGPT drive `create_course`, `add_blocks` and `import_course` with the person's own model.

## P2: AI tutor for learners

**Rise:** a course-aware chat inside the player (button text, avatar, analytics), on Articulate's metered models.

**Decision needed first:** which model provider (an OpenAI-compatible endpoint, like narration uses, or the
Anthropic API), who pays for it, and the data policy (learner questions leave the LMS; retention; whether the
tutor is allowed in packages that run offline).

**Proposal once decided**
- Live packages only (they already call the CourseForge server). Full packages can't hold a key safely.
- Server: `POST /api/live/:token/tutor` with `{ question, lessonId, history (≤6 turns) }`. The prompt is
  built from that course version's text (lesson and block plain text, glossary), and answers must cite a lesson.
  Rate limits per launch and per package; no learner identifiers stored. Per-package switch, button text and
  avatar in the live-package options.
- Player: a lazily loaded `Tutor` panel (outside the 150 KB initial budget), an ARIA live log, and a "Go to
  lesson" button on each citation. Reduced motion respected.
- Analytics: question counts and an export of anonymised questions on the results page (like surveys).
- **Size:** 2 days after the provider decision.

## L4: Track completion by a Storyline block (✅ built 2026-12-06)

**As built:** the Storyline frame stays sandboxed (opaque origin), so instead of a shim on the parent, the studio
injects a bridge script (`apps/studio/src/lib/storyline-bridge.ts`) into every page of the package, when served
and when exported. It defines `API` and `API_1484_11` in Storyline's own window and posts completion, pass/fail
and score to the player; the block accepts messages only from its own frame. `tracking.completeBy = "storyline"`
plus `storylineBlockId`. Tests: `tests/storyline-tracking.e2e.mjs` (strict SCORM 1.2 and 2004 LMS).

Original spec:

**Rise:** "Track using a Storyline block": the course completes when an embedded Storyline output completes.

**Proposal:** first confirm the Storyline block's iframe is same-origin in exported packages (it should be: the output ships inside the package). Then the player can install a minimal
`window.parent` SCORM-API shim *for the iframe* (`LMSSetValue("cmi.core.lesson_status", …)` and the 2004
equivalent) that relays completion, success and score to the block via `track({type:"storyline"})`. New
tracking option `tracking.completeBy = "storyline"` with a `storylineBlockId`. The studio dialog lists the
course's Storyline blocks. Tests: a fixture Storyline output that calls the API, plus the strict SCORM 1.2 LMS
from `live.e2e`. **Size:** 1 day.

## L5: Share links with a guestbook and analytics

**Rise:** Quick Share (a public link, with an optional guestbook asking for a name and email), view tracking,
per-learner completion, expected audience, and an analytics dashboard with AI insights.

**Proposal:** a `ShareLink` model (course, published version snapshot like live packages, `guestbook: off |
name | name+email`, expected audience count, expiry). `/s/:token` serves the web export of that version. The
player reports through the existing `/events` route with an optional guest identity (only with a guestbook,
and stated on the guestbook form). The results page shows views, completion rate against the expected audience,
average score, a per-guest table and a CSV. AI insights: an MCP tool `get_share_results` lets the person's own
assistant summarise them. Privacy: guest emails are personal data, so add retention (deleted with the link) and
an owner-only view. **Size:** 2–3 days.

## L6: Reach 360, Thinkific, AICC

Reach 360 and Thinkific are third-party platforms. Their importers take SCORM 1.2 or 2004, which CourseForge
exports already, so no work is needed unless one rejects a package. AICC stays deferred (it was deferred in
Phase 5 step 6). Very few current LMSs require it, and SCORM 1.2 covers the same LMSs.

## Rise importer: survey blocks

The Survey block was built from the live Rise editor. No exported Rise course with a survey is available as a
fixture. When one is, map Rise's `survey` items (`scale`, `sentiment`, `multipleChoice`, `multipleResponse`,
`shortResponse`, `longResponse`, `required`, end labels) onto `SurveyQuestion` in
`packages/import/src/rise.ts`. The field names should be confirmed from a real export before writing it.
