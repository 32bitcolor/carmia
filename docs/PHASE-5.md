# Phase 5: Beyond Rise

**Exit criterion (plan §2.11):** public v1.0 launch: repo, docs site, demo course, one-line Docker install.

Phase 5 is the largest phase (about 6 weeks in the plan), so it ships in steps. Each step goes to dev when it's done. Prod follows only when the owner asks.

## Steps

### Step 1: Tier-2 questions

New question kinds, in the shared `Question` model. They work in knowledge checks, quizzes and banks:
- **hotspot:** click the right region(s) of an image. Studio gets a visual region editor; keyboard and screen-reader users choose regions from a list.
- **numeric:** a number with a tolerance, answered with a slider or a number field (with a unit).
- **rating (likert):** a 3–7 point scale with end labels. No right answer, not scored.
- **reflection:** free response with an optional sample answer shown after submitting. Not scored.

Plus:
- **Confidence rating:** an optional "How sure are you?" step. It's reported to the LMS (xAPI result extension) and shown on the quiz review ("sure but wrong" is flagged).
- **Skip-ahead pre-tests:** a quiz can list lessons that are marked complete when the learner passes it.
- LMS reporting for every new kind: SCORM `choice`/`numeric`/`likert`/`long-fill-in` (`fill-in` in 1.2), xAPI interaction types, and `neutral` results for unscored kinds.
- Validator, print/PDF, MCP schema and guidance, and studio editors for all of the above.

### Step 2: Storytelling blocks and block templates

- **Before/after** image comparison slider (keyboard operable).
- **Card grid**, **hero cover** (full-bleed title band with motion), **stat counters** gain icons and cards.
- **Glossary terms** with inline tooltips (course-level glossary, marked in rich text) and **footnotes**.
- **Block templates:** save any block, or a run of blocks, as a reusable template (org-wide); insert from the block picker; MCP `list_templates` / `insert_template`. Deferred from Phase 4.

### Step 3: Scenario 2.0

- A **visual node-graph editor** for the scenario block: scenes as nodes, choices as edges, drag to connect, auto-layout, dead-end and unreachable warnings shown on the graph.
- **Variables and scoring** (choices change variables; endings can depend on them), a **character library** with **emotion states**.

### Step 4: Scrollytelling and interactive video

- **Scrollytelling section:** a sticky media pane (image, chart or video frame) that changes as text steps scroll past. Reduced motion falls back to a stacked layout.
- **Interactive video:** chapters, in-video questions that pause playback, hotspots on the video, and branching to another clip or lesson.

### Step 5: Custom block canvas

A free-form block that does what Rise's custom block can't: a responsive grid **with layering**, element **states** (normal, hover, selected, visited), **triggers** (click, hover, enter view, timeline) that change states, show or hide elements, set **variables** or navigate, and a simple **timeline** for entrance animation. One renderer in the player; a dedicated canvas editor in the studio; MCP tools to build it.

### Step 6: Platform

- **LMS verification, LearnUpon first** (owner's decision, 2026-10-31): test SCORM 1.2/2004 and xAPI packages in LearnUpon, document its quirks and settings in the help centre, then Moodle, Canvas, Cornerstone and Workday.
- **Live packages:** a thin SCORM shim that loads the latest published version from the server (like Rise's connected packages).
- **AICC** export (only if cheap after live packages).
- **XLIFF 2.0** export and import, including code-block strings; per-language course variants; RTL-correct player.
- **Importers:** Markdown, DOCX, PPTX, PDF → lessons, and the Rise importer (Phase 0 spike) productised in the studio and MCP.
- **MCP Apps inline player:** the course preview renders inside Claude / ChatGPT where the client supports MCP Apps; screenshots everywhere else.

### Step 7: v1.0 launch

- Docs site (install, authoring, MCP, block reference, self-hosting), a public demo course, and a one-line Docker install.
- Making the repo public is the owner's call; it isn't done without asking.

## After v1 (to-do)

- **Rise microlearning extras** (from a crawl of Rise, 2026-11-06): a gallery of ready-made microlearning templates by topic; **AI Tutor** (learners ask an AI about the content; courses too); **Quick Share** (a public learner link with view tracking).
- **Rise's other course types** (seen in its player, 2026-11-06): Guide ("guide"; Rise's player also has a separate microlearning variant labelled Quick Reference, "quickReference"), Training Deck ("presentation"), Interactive Video and Scenario. They import as courses today (with a note).
- **Microlearning**: DONE 2026-11-06 (format "microlearning", one-page player, stepped pacing, library type filter, Rise import). Original request (2026-11-05): Rise's single-lesson course type for one focused objective (Create new → Microlearning). Design and build a CourseForge equivalent: creation flow, a single-page player layout without the lesson menu, and export/LMS support.
- **Rise import:** map Storyline blocks (needs a sample export).
- **Notifications** (owner request, 2026-11-06; low priority): in-app DONE 2026-11-06 (sidebar Notifications); email (SMTP, per-person kinds) and Slack (incoming webhook, owner-chosen kinds) DONE 2026-11-06; kinds: image-review, refresh-failed, review-comment, course-shared. Still to do: mentions, live-package updates, digests, a Slack app (instead of a webhook). Original scope: in-app (a bell with unread items: comments, mentions, shares, review activity, live-package updates), email (per-person preferences, digests), and Slack (an org-level webhook or app posting to channels). Design the events once and send them to each channel.
- **Rise design-settings parity**: DONE 2026-11-06 (see docs/research/rise-design-settings-audit.md). Original request (2026-11-05): audit Rise's per-block Style and Format tabs (custom background colours and images, content width, card and accent colours, overlay and alignment options, per-variant options) and course-level theme settings (fonts, colours, cover layouts, navigation, lesson headers). Map each in the importer, and build any CourseForge lacks in the renderer and inspector.
- **Left navigation**: DONE 2026-11-06. Collapsible sidebar (Courses, Review, Brand kits, AI connections, Admin; Help, account, sign-out), drawer on small screens, a Review page (courses in review with open comments), and library search, filters, sort and grid/list views.
- **Course library organisation** (owner request, 2026-11-05), matching Rise's Library:
  - **Private & Team folders:** DONE 2026-11-06.
  - **Shortcuts:** DONE 2026-11-06 (star; Shortcuts tab; first eight in the sidebar).
  - **Course sharing:** DONE 2026-11-06. Rise model: new courses private (Admin default), share with people (edit/view, capped by role), team folders, everyone-in-org visibility; existing courses stayed org-visible. Same rules for MCP. Follow-ups: MCP tools for folders/sharing; groups (share with a team of people); denormalise course descriptions so the library doesn't decode every document.
  - **Search and filters:** DONE 2026-11-06 (titles, descriptions and lesson titles; owner, status, sort, grid/list). Add a folder filter when folders exist.

## Progress

- Prod was promoted to Phase 4 (`cea2511`) on 2026-10-30, at the owner's request, before Phase 5 started.
- **Step 1 done** (2026-10-30). Delivered:
  - **Four new question kinds** in the shared model, everywhere questions go (knowledge checks, quizzes, banks):
    - **hotspot:** regions drawn on the question's image; single or multiple correct regions.
    - **numeric:** an answer ± a tolerance, as a field or a slider, with a unit.
    - **likert** (shown as "Rating" in the studio): a 3–7 point scale.
    - **reflection:** free text, an optional minimum word count, and a sample answer shown afterwards.
  - Likert and reflection are **unscored**: a neutral result, no retry, and they never count towards a quiz score. A quiz made only of them is a survey: no score ring, "Thanks for your responses".
  - **Confidence rating** on any scored question. Quiz reviews flag answers the learner was certain of but got wrong.
  - **Pre-tests:** a quiz's `skipLessons` are completed when the learner passes it. The intro says how many lessons it can skip.
  - **Keyboard and screen reader:** hotspot regions are radio buttons (or checkboxes) named by their labels; the slider has a value text and counts as unanswered until moved; likert points read as "5, Strongly agree". The sidebar now also announces completed lessons.
  - **LMS reporting**, verified by the strict SCORM runtime and the SQL LRS (`node apps/studio/tests/lms.e2e.mjs tier2`):
    - hotspot → `choice`; numeric → `numeric` (key `330` in 1.2, `320[:]340` in 2004 and xAPI)
    - likert → `likert`; reflection → `long-fill-in` (`fill-in` in SCORM 1.2)
    - unscored → result `neutral`, weighting 0, no answer key; xAPI has no `success`
    - confidence → xAPI result extension `https://courseforge.dev/xapi/extensions/confidence` (1–3)
  - **Studio:** the kind switcher has all nine kinds. Hotspot questions get a visual region editor: drag to draw, move or resize, plus labelled rows with exact positions for keyboard users. Quiz settings get a lesson checklist for pre-tests.
  - Validator rules (no image, no correct region, one region only, unlabelled region, answer outside min–max, slider with too many steps), print/PDF layouts, and MCP schema examples and guidance for every kind.
  - Gates: unit 106, player Playwright 87 (new `questions-t2.spec.ts`: every kind by keyboard, axe light and dark, pre-test scoring), studio Playwright 5, `questions-t2.e2e.mjs` (MCP + drawing a region with the mouse), LMS harness 79 checks.
  - Bug found and fixed along the way: the question's `.cf-hotspot` classes collided with the labeled graphic's markers and collapsed the image. They're now `.cf-hsq*`.
- **Step 2 done** (2026-10-30). Delivered:
  - **Three new blocks** (31 in total), lazy-loaded in one chunk:
    - **Hero:** full-bleed (text over a slow push-in image), split, or centred on a brand band; optional button, three heights. It choreographs its own entrance.
    - **Cards:** image, icon or overlay variants, 2–4 columns; any card can link to a URL, an email or a lesson.
    - **Before / after:** a slider (a real range input over the images: drag, click or arrow keys, with a spoken value) or a toggle.
  - **Icons:** a built-in set of 40 named icons, used by cards and now by stats too (loaded on demand, so they stay out of the initial bundle).
  - **Glossary and footnotes** at course level:
    - Rich text links them as `#term:ID` and `#fn:ID`.
    - Learners get a definition popover on terms (click, Enter or hover; Escape returns focus; wired with `aria-describedby`) and a **Glossary** page in the course menu.
    - Footnotes are numbered per lesson in reading order, listed under "Notes" at the end, with links back. They jump in-page by script, because the player routes on the URL hash.
    - Studio: a "Glossary and notes" view, plus **Glossary term** and **Footnote** buttons in the formatting toolbar (link an existing term or create one from the selection).
    - MCP: `update_course` takes `glossary` and `footnotes`.
  - **Block templates:**
    - Five built-in templates: Lesson opener, Concept and check, Three key ideas, Compare and reflect, Wrap-up.
    - Org-wide saved templates (Prisma `BlockTemplate`): "Save as template" on any block, "Save blocks as template" on a lesson, and a **Templates** tab in the block picker.
    - Inserting gives every block and item fresh ids and remaps internal references (scenario `next`/`start`, sorting `categoryId`). Course-specific links (lesson jumps, bank draws, glossary and footnote references) are removed on save.
    - MCP: `list_templates`, `insert_template`, `save_template`.
  - **Validator:** dangling term and footnote references, empty or duplicate glossary terms, uncited footnotes, hero placement, cards missing images, before/after showing the same image, broken card and hero lesson links.
  - **Safety:** adding a block whose id already exists in the course now gives it a fresh id. Found because the built-in templates first shared one placeholder id.
  - **Gates:**
    - unit 112; player Playwright 94 (new `story.spec.ts`: axe light and dark, glossary keyboard path, footnote jumps, hero/cards/before-after by keyboard); studio Playwright 5
    - `story.e2e.mjs` (templates over MCP and from the picker, toolbar glossary and footnote, glossary view); LMS harness all pass
    - player initial JS 145.4 KB of 150 KB
  - **Fixed along the way:**
    - The image block's inner `.cf-hero*` classes would have collided with the new hero block's section class, so they're renamed `.cf-imghero*` (no visual change).
    - The formatting toolbar now renders into `document.body`, so neighbouring blocks no longer cover or clip it.
    - Player Playwright runs the frame-timing and visual-baseline specs last and alone, because they flaked under parallel load.
- Prod was promoted to step 2 (`e3d17f7`) on 2026-10-30, at the owner's request.
- **Step 3 done** (2026-10-30). Delivered:
  - **Scenario 2.0 schema** (backwards compatible: existing scenarios still validate and play the same):
    - **Variables** (up to 10): name, starting value, optionally shown to learners.
    - **Choice effects** (add or set). **Decision scenes** have routes (`≥ > ≤ < =` on a variable) and an "otherwise" fallback. A decision scene with no text routes straight on.
    - `{{Variable name}}` in scene text shows the value.
    - A **cast** of up to 8 characters with a picture per **emotion** (neutral, happy, concerned, upset, surprised); scenes pick `characterId` + `emotion`.
    - Scene **labels** and map **positions**.
  - **Shared logic** in `@courseforge/schema/scenario`: endings, decisions, routing, effects, interpolation, edges, and `analyzeScenario`. That's unreachable scenes, loops with no way to an ending, decisions without a fallback, unknown variables and broken links. The player, the validator and the studio map all use it.
  - **Player:**
    - Visible variables as chips that pop when they change; a screen-reader announcement says what changed.
    - Cast avatars swap with the emotion, and the emotion is read as "(looks upset)".
    - Restart resets the variables. Focus moves to each new scene once it mounts.
  - **Studio, the scenario map** ("Open scenario map" in the block settings; React Flow, studio only):
    - Scenes are cards showing their choices, routes and "otherwise".
    - Drag from a choice's dot onto any card to link it, or onto empty space to create the next scene, already linked.
    - Drag cards to arrange, or press **Arrange** for a layered layout. Delete removes scenes and links and cleans up references.
    - Problems are flagged on the cards and listed in the header (click one to select that scene).
    - The side panel edits the selected scene and the cast and variables, with pickers for scenes, characters and variables instead of raw ids, so everything also works by keyboard.
    - The map dialog has no axe violations, and workspace shortcuts are paused while it's open.
  - **Validator:** stuck loops, decisions without a fallback, unknown variables and cast members, unused variables, characters without pictures.
  - **Print/PDF:** the scenario script shows effects and decision routes.
  - **MCP:** guidance for cast, effects, decisions and `{{variables}}`; block schema docs are generated.
  - **Gates:**
    - unit 117 (new scenario logic tests); player Playwright 96 (new `scenario.spec.ts`: good and bad paths by keyboard, decision routing, emotions, restart, axe light and dark); studio Playwright 5
    - `scenario.e2e.mjs` 14 checks (MCP build, map drag-to-link, drop-to-create, side panel, delete, arrange, axe, Escape)
    - quiz, Tier-2 and story e2e and the LMS harness all pass; player initial JS 145.3 KB
- Prod was promoted to step 3 (`5c45131`) on 2026-10-30.
- **Interlude, before step 4: help centre, administration and account controls** (2026-10-31, at the owner's request). Delivered:
  - **Sessions are server-side now** (Prisma `Session`; the cookie carries its id). That makes three things possible: owners can sign people out, suspended members are locked out on their next request, and each person can see and end their own sessions.
    - Existing sessions without an id are signed out once by this change.
  - **Admin area** (`/admin`, owners only). It replaces the old Members page.
    - **Overview**: counts, storage, activity, failed sign-ins.
    - **Members**:
      - search and filter; edit name or email; roles; reset password (one-time, must change at next sign-in); sign out everywhere; suspend and reactivate
      - remove with a transfer of courses, uploads, brand kits and templates to a chosen member, confirmed by typing their email
      - new members also choose their own password at first sign-in
    - **Courses**: every course; filter; transfer ownership; delete with title confirmation.
    - **AI access**: every connection and token across members, with revoke.
    - **Audit log** (Prisma `AuditEvent`): sign-ins, failures, lockouts, members, roles, courses, exports, review links, tokens, templates and settings. Filters, paging and CSV export (formula-safe).
    - **Settings** (Prisma `OrgSettings`), enforced server-side:
      - organisation name and logo (header and sign-in page)
      - minimum password length, session length, idle timeout, sign-in lockout
      - review links (on/off, password required, maximum expiry)
      - AI assistants (on/off, viewer access)
  - **Your account** (`/settings/account`):
    - profile (an email change needs the password)
    - password: changing it signs out your other browsers
    - signed-in browsers, with sign-out
    - preferences: editor motion, open settings on select, shortcut hints. The editor applies them.
    - **Download my data** (JSON, no secrets)
  - **Help centre** (`/help`, public so sign-in trouble can be looked up):
    - 20 task-focused articles in `docs/help/*.md` across seven sections, with 16 screenshots (`node apps/studio/tests/help-screens.mjs` regenerates them).
    - The block and question-type references are generated from the schema.
    - Instant search, an on-page contents list, previous/next links, and a Help link in the header and the editor.
  - **Also added:**
    - **Check** in the editor: the course check (alt text, broken references, answer keys, scenario paths, design advice) that was only available to AI assistants. Click an issue to go to its block.
    - The player's **Skip to lesson** link.
    - Deleting saved templates from the block picker.
    - Hiding the legacy one-off speaker field in the scenario map when a cast exists.
  - **Bugs found and fixed along the way:**
    - Member menu actions (suspend, sign out) closed their menu in `onClick`, which unmounted the form before it submitted, so the action never ran.
    - The admin lockout needed waiting for results in tests.
    - A stuck Turbopack dev server reloaded every page endlessly ("HMR hash mismatch"); the fix was `rm -rf apps/studio/.next`.
  - **Gates:**
    - `admin.e2e.mjs` 39 checks (axe on every admin and account page); `help.e2e.mjs` 63 checks (axe on every article, images, links, search, signed-out access)
    - studio Playwright 5; player Playwright 96; unit 117
    - quiz, Tier-2, story and scenario e2e and the LMS harness all pass
- **Fixes before step 4** (2026-10-31):
  - Image-search contact sheets showed empty boxes instead of numbers on servers: the studio image had no fonts. It now installs DejaVu.
  - `search_images` now says when it fell back to Wikimedia Commons and accepts a `source` argument.
  - A failing Openverse is skipped for 10 minutes instead of being waited on every search. Openverse was unreachable from both the homelab and the m18 that day.
- **Step 4 done** (2026-10-31). Delivered:
  - **Scrollytelling block** (33 blocks in total):
    - Text steps scroll past a sticky image that follows the step in view: *side* (image beside the steps, left or right) or *overlay* (steps over a full-width image). Steps without an image keep the previous one.
    - The active step gets an accent edge. The others aren't dimmed, which would fail contrast.
    - Each step's image description is in the text for screen readers.
    - Stacks with inline images on narrow screens, in print and in the editor.
  - **Interactive video block** (uploaded MP4/WebM; YouTube stays in the Video block):
    - Chapters (jump buttons, with the current chapter marked).
    - Questions that pause playback; seeking past one still stops there. All nine question types, and `requireCorrect` offers "Try again" or "Rewatch this part".
    - Hotspots on the video that pause it and explain something on screen.
    - Choices at the end: rewatch from a time, go to a lesson, or open a URL.
    - Native controls kept (keyboard, captions, speed, fullscreen). Overlays take focus. A question taller than the video grows the stage instead of being cut off. Answers are tracked like knowledge checks, and the block completes when the video ends with every question answered.
  - **Also:** validator rules for both blocks, print layouts (video chapters and questions as a sheet), MCP guidance, and inspector forms.
    - Adding a question in a form now starts from a valid example.
    - Copying a list item no longer turns `feedback.correct` text into a boolean.
  - **Gates:**
    - unit 124; player Playwright 103, with the new `step4.spec.ts` (sticky image follows the steps, mobile stacking, the full video journey by keyboard, axe light and dark)
    - the test clip is served with byte ranges, because browsers can't seek without them
    - studio Playwright 5; player initial JS 145.8 KB
  - **Flaky tests fixed:** the keyboard test waits for the cover button, and visual baselines wait until every block is revealed.
- **LearnUpon xAPI fixed** (2026-11-03): LearnUpon authenticates Tin Can requests by the extra parameters on the launch URL, so the player now sends them with every LRS request (as Rise's TinCanJS does) and posts statements one at a time. Verified in the LearnUpon sandbox (fail, resume, pass). Prod promoted to `794aad8`.
- **Step 5 done** (2026-11-03). Delivered:
  - **Custom canvas block** (`canvas`, 34 blocks in total), lazy-loaded in its own chunk:
    - **Elements:** text, image, shape (box, pill or circle, may hold text), button and icon, placed in % of a fixed-shape canvas (16:9, 3:2, 4:3, 1:1, 4:5) and sized in canvas units, so the layout scales as one. Later elements sit on top (layering).
    - **Theme surfaces only** (none, page, subtle, raised, brand-tint, brand, inverse): text colours follow the surface, so contrast stays solved. No free colours.
    - **States:** hover (also on keyboard focus), selected and visited, each overriding only what it sets: surface, outline, shadow, opacity, scale, rotation, text or picture.
    - **Triggers:** click (Enter/Space), hover (focus), enter-view, time and variable. Actions: show, hide, toggle, set-state, toggle-selected, set-variable, add-variable, go-to-lesson, next-lesson, open-url, complete and replay. Conditions (all must hold) are read at the moment a trigger fires, so paired triggers work as if/otherwise. A variable trigger fires when its conditions become true, cascading at most 8 rounds.
    - **Variables** (up to 10), shown in text with `{{Name}}`.
    - **Timeline:** an entrance per element (fade, rise, drop, slide, scale, blur) with a delay and duration, starting when the canvas comes into view. Reduced motion shows everything at once.
    - **Accessibility:** clickable elements are real buttons (toggles report `aria-pressed`); hidden elements leave the tab order and accessibility tree; newly shown text is announced in a live region; reading order is top-to-bottom, left-to-right.
    - **Small screens:** `stack` (default) lists elements in reading order at normal type sizes; `scale` keeps the shape.
    - **Completion:** a `complete` action, or else visiting every clickable element, or else on view. It can gate a Continue block.
  - **Shared logic** in `@courseforge/schema/canvas` (`runTriggers`, `clickElement`, `readingOrder`, `completionRule`, `analyzeCanvas`), used by the player, the validator, the editor and MCP.
  - **Studio canvas editor** ("Open canvas editor" in the block settings), drawn by the same renderer (`CanvasStage` from `@courseforge/blocks/canvas`):
    - drag to move and handles to resize, snapping to a 24-column grid (Alt for free placement)
    - arrows nudge, Alt+arrows resize, `[` `]` change the layer, Delete removes, Ctrl+D duplicates; exact position fields
    - a layers panel (top first) with "starts hidden" and layer order; elements that start hidden are ghosted
    - element, states, entrance, triggers and canvas settings, with element and variable pickers instead of ids and triggers summarised as sentences ("Click “The desk” → show, hide, set variable")
    - a live preview that runs the real canvas, and a problems list
  - **Validator:** canvas title, empty canvas, broken element and variable references, missing labels and alt text, hidden elements nothing shows, inert buttons, elements outside the canvas, text with no surface on a picture, lesson links.
  - **MCP:** `update_canvas` (settings, variables, add/update/remove elements and triggers by id; returns the canvas's problems), schema docs and design guidance. Print/PDF lists every element in reading order, marking those revealed online.
  - **Runtime:** `lessonIds` in the lesson runtime, for "next lesson".
  - **SchemaForm:** `showWhen` metadata on canvas fields, canvas pickers, per-list row summaries, `addLabel`s, and an optional choice with no default can now be left "Not set".
  - **Help:** a new "Custom canvas" article with a screenshot.
  - **Gates:**
    - unit 133 (new `canvas.test.ts` and validator tests); player Playwright 109, with the new `canvas.spec.ts` (keyboard journeys, toggles, timed and variable triggers, navigation, timeline and reduced motion, stack and scale on phones, axe light and dark)
    - `canvas.e2e.mjs` 25 checks (MCP build and repair, drag with snapping, resize, keyboard, layers, states, triggers, preview, axe on the editor and the preview)
    - studio Playwright 5; scenario, story, quiz, Tier-2 and help e2e and the LMS harness all pass; player initial JS 146.0 KB
  - **Flaky test fixed:** the step 4 hotspot axe check could run while the overlay was still fading in (it accepted opacity 0). It now waits for opacity 1.
- **Step 6, part 1: live packages done** (2026-11-03). Delivered:
  - **Live LMS packages** (Rise's "connected packages"): **Export → LMS package… → Live package** creates a ZIP holding only a shim `index.html` and the standard's manifest (SCORM 1.2, SCORM 2004, cmi5 or xAPI). At each launch the shim fetches the published course from `GET /api/live/<token>/course` (public, CORS, no cookies) and the current export player from `/api/live/player/<file>`, then runs them inside the LMS frame, so SCORM API discovery and xAPI/cmi5 launch work exactly as in a full package.
  - Prisma `LivePackage` (token hash + sealed token, snapshot, version, launches, turned off). **Publish update** replaces the snapshot; learners get it at their next launch. **Turn off** answers 410 and the shim tells learners the course was withdrawn; an unreachable server gets an offline message with Try again.
  - **Resume across versions:** suspend data now carries a 4-character key per lesson, so progress follows lessons that were added, removed or reordered. Older packages still decode by position.
  - Media URLs are made absolute on the server; uploaded assets now send `Access-Control-Allow-Origin: *` (custom brand fonts load cross-origin).
  - **MCP:** `create_live_package` (signed 1-hour download link), `list_live_packages`, `publish_live_package`. Audit events for create, publish and turn off.
  - **Help:** a new "Live packages" article with a screenshot; the LMS article links to it.
  - **Gates:** unit 134; player Playwright 109; player initial JS 146.1 KB; LMS harness passes; help e2e 71; new `live.e2e.mjs` 24 checks (signed download, shim contents, a strict SCORM 1.2 LMS on another origin, cross-origin styles and fonts, publish → relaunch shows the update, progress follows a moved lesson, the dialog's list/publish/create/turn off, axe on the dialog, withdrawn and offline messages).
  - Testing note: Chrome blocks a public page from calling `localhost` (Private Network Access), so the e2e serves the studio as `http://cf.test`. In production the same applies when a cloud LMS launches a CourseForge that's only on a private network; the help article says so.
- **Step 6, part 2: translation and right-to-left done** (2026-11-03). Delivered:
  - **Translatable text by schema:** `PlainText` and `RichText` carry marker checks (they survive `.describe()`/`.default()`), and `@courseforge/schema/translate` walks the schema beside the document, so only real text is extracted, never ids, URLs, code or enum values. Unit ids are paths built from the surrounding ids (`lessons[l1].blocks[b2].content.items[i3].text`), so they survive reordering. Image alt text, credits and fill-in answers became text types.
  - **Player labels:** every learner-facing string in the player and blocks (about 200: buttons, status, screen-reader names, print layouts) moved to `@courseforge/schema/labels` with English defaults, an ICU subset for plurals (`Intl.PluralRules`, so Arabic's six forms work) and `course.labels` overrides. The defaults are split: the shell's are in the initial bundle, and quiz/question, lazy block and print labels load with their chunks. Player initial JS 147.9 KB (+1.8 KB).
  - **Right to left:** `course.locale` sets `<html lang dir>`; the stylesheets use logical properties throughout (about 60 rules converted); `--cf-dir` signs horizontal movement; arrow icons mirror with `scale`; progress bars fill from the start edge; quiz questions slide in from the reading side. Media keeps its geometry: before/after, hotspots, canvas, audio and video timelines. The editor canvas follows the course's direction too.
  - **XLIFF 2.0** (`@courseforge/schema/xliff`): one unit per field; rich text split into one segment per paragraph/list item with block tags in `<ignorable>` and inline formatting as `<pc>`/`<ph>` codes over `<originalData>` (exact round trip, translators can reorder codes); notes for labels and `{{variables}}`; a small DTD-free XML reader; XLIFF 1.2 refused with a hint.
  - **Translated copies:** `Course.sourceId` + `locale` (Prisma), `course.translation` in the document. Import rebuilds the translation from the source's current content plus the translated text (new blocks come along; earlier translations are kept for units a file doesn't cover; text changed since export is counted). Studio: **Export → Language and translations…** (course language, translations list, XLIFF download, import). MCP: `get_translation_units`, `apply_translation`, `list_translations`; `update_course` takes `locale` and `labels`; design guidance covers translation.
  - **Bugs found and fixed:**
    - With reduced motion, a flipped flashcard's answer was invisible (its back face kept `rotateY(180deg)` with backface hidden). Playwright's visibility check ignores backface culling, so the tests had passed; the RTL spec now checks the transform.
    - Opening a course in the editor rewrote rich text that contained a list: Tiptap's trailing-node extension appended an empty paragraph, and that update saved the normalised HTML, adding `target="_blank"` to every link (including `#term:` links). The trailing node is off, links are stored bare (the player adds `target`/`rel` to web links), and the editor saves only after the author has been in the field.
  - **Help:** a new "Languages and translation" article.
  - **Gates:** unit 144 (new `translate.test.ts`, `xliff.test.ts`, state keys); player Playwright 113 with the new `rtl.spec.ts` (Arabic cover with Arabic plurals, mirrored layout, keyboard journey through accordion, flashcards, knowledge check and quiz, the menu on a phone, axe light and dark); `translations.e2e.mjs` 25 checks.
- **Step 6, part 3: importers done** (2026-11-03). Delivered:
  - **`@courseforge/import`** (was `rise-import`, MIT): `importFile(name, bytes)` sniffs the format and returns `{ course, report, media }`. Pictures come back as `media:<key>` references for the caller to store. `data:` images are lifted into media too.
  - **One converter for documents:** every document importer produces HTML, and `htmlToCourse` holds the rules. A heading level used once at the top is the title (a short line above it, such as a date, is allowed), the next level splits lessons, and deeper headings start text blocks. Paragraphs and lists become body text (sanitised to the rich-text subset), a paragraph that's only a picture becomes an image block, and tables, code (with language), quotes (with attribution) and rules map to their blocks. GitHub alerts become notes, and a "?" question followed by a task list becomes a knowledge check.
  - **Word** via mammoth (semantic, not visual): Title/Subtitle styles, captions under pictures, alt text, external files off.
  - **PowerPoint** read directly from the OOXML (fflate + the schema's XML reader, which now keeps qualified attribute names for `r:id`):
    - Structure: the title slide, PowerPoint sections (or Section Header slides) become lessons, otherwise one lesson per slide.
    - Content: shapes in reading order, nested bullets, bold/italic/links, tables and alt text.
    - Left out: hidden slides, and logos repeated on 60% or more of slides. Speaker notes are optional; charts and SmartArt are reported.
  - **PDF** via unpdf (pdf.js), from the text layer:
    - Headings: the body size is the one with the most characters, and larger sizes are levels. Standalone bold lines at body size are headings below them, nested by "2.1" numbering. Real font names need `fontExtraProperties`.
    - Removed: running headers, footers and page numbers, and rotated text.
    - Text: paragraphs are rejoined across lines and pages, with hyphenation undone; bullets and numbers become lists.
    - Scanned or password-protected PDFs get a clear error.
    - On a real 20-page technical report this gives 9 lessons with numbered sub-sections.
  - **Rise:** the export zip (any of its three embed forms, including locale files) is read with its `assets/`, and pictures are stored. A picture missing from the upload drops its block, and the report says so.
  - **Markdown** zips (Notion/Obsidian style) resolve relative pictures; front matter `title`/`description` are used.
  - **Studio:**
    - **Import…** on the Courses page: a drop zone, a speaker-notes option for .pptx, and a result with "Not imported" / "Worth checking".
    - `POST /api/import`: streamed to disk and outside `proxy.ts`, like uploads; 100 MB.
    - `lib/course-import.ts`: stores pictures as WebP assets, copies up to 40 linked web pictures, applies the default brand kit (not for Rise), validates, and creates the course. New audit event `course.imported`.
  - **MCP:** `import_course` takes `file_name` plus exactly one of `text`, `file_base64` or `file_url` (SSRF-safe fetch), with `include_speaker_notes`. Server instructions and design guidance cover importing and the Markdown conventions.
  - **Help:** a new "Importing documents and Rise courses" article, with a screenshot of the result dialog.
  - **Gates:**
    - unit 163, including the new `import.test.ts`. Its fixtures come from `packages/import/src/fixtures/build.ts`, which generates real .docx, .pptx, PDF and Rise zips.
    - `import.e2e.mjs`: 21 checks, also run against a production (standalone) build. `NEXT_DIST_DIR=.next-check` lets one build beside `next dev`.
    - translations 25, help 75, admin 39; mcp and studio-editor OK; the player is unchanged at 147.9 KB.
- **Step 6, part 4: inline course preview (MCP Apps) done** (2026-11-03). Delivered:
  - **`preview_course`** (MCP) declares `_meta.ui.resourceUri: ui://courseforge/course-preview.html` (plus the legacy `ui/resourceUri` key). Its model-visible result is a one-line summary with the editor link; `structuredContent` holds only the ids.
  - **The app** (`lib/mcp/preview-app.ts`, served as `text/html;profile=mcp-app`) is a small vanilla script:
    - Handshake: `ui/initialize` (protocol 2026-01-26), then `ui/notifications/initialized`.
    - It waits for `ui/notifications/tool-result` and loads the course through the app-only `get_course_preview` (`visibility: ["app"]`), so the full course never enters the model's context.
    - It boots the real export player from `/api/live/player/` (as live packages do), with media made absolute. It opens at a lesson through the player's `#/lesson/` route.
    - Inline it asks for 680 px (`size-changed`). Its toolbar offers **Full screen** (`ui/request-display-mode`) and **Open in editor** (`ui/open-link`). Errors and cancellations show a message, and it answers `ui/resource-teardown`.
  - **CSP** declared in the resource's `_meta.ui.csp`: this server plus Google Fonts for resources, this server for connections, and YouTube/Vimeo frames for video blocks.
  - Hosts without MCP Apps get the text and are pointed to `render_preview` screenshots; server instructions now say to use `preview_course` for the person and `render_preview` to check the design.
  - **Test:** `mcp-app.e2e.mjs` (18 checks) is a minimal spec-following host:
    - It reads the resource over MCP and renders it in a `sandbox="allow-scripts"` iframe (opaque origin), under a CSP built only from the declared domains.
    - It pushes tool-input and the result of a real call, and proxies the app's `tools/call`, enforcing visibility.
    - Checks: handshake, player rendering at the deep-linked lesson, pictures and fonts loading with no CSP violations, size, open link, full screen, and error display. The studio stands in as `http://cf.test` because Chrome's Local Network Access blocks a sandboxed frame from calling localhost.
  - Not yet verified in a real host (Claude): that needs the dev or prod server connected to Claude as a custom connector.
- **Step 6, part 5: Moodle verified; AICC deferred** (2026-11-03).
  - **Moodle lab:** LXC 114 `moodle` on the Proxmox host, http://10.0.1.237 (static), Debian 13, Moodle 5.3 (`MOODLE_503_STABLE`, docroot `public/`), PHP 8.4, PostgreSQL 17, cron timer. It has a course `cftests` (id 2) with lab users `teacher` and `learner`, created by `/var/moodledata/cflab-setup.php`. `public/cflab-login.php` signs lab users in for tests, locked to a secret key (`/var/moodledata/cflab.key`) and to private-network clients; delete it to disable.
  - **`moodle.e2e.mjs`:** 23 checks. For SCORM 1.2, SCORM 2004 and a live package, the teacher uploads through Moodle's activity form and file picker, and the learner plays in Moodle's player. Results come from Moodle's own activity page and report.
    - Passed/Incomplete: fail (50%), exit, resume the same attempt, retry the missed question, pass. Moodle shows 1 attempt at 100%.
    - Passed/Failed: Moodle reopens the failed attempt in review mode (`lesson_mode=review`). Start a new attempt starts fresh, and a pass gives 2 attempts with 100% reported.
  - **Player:** in review mode, the notice now also appears above a quiz and tells learners to start a new attempt (it was only on the cover, so a learner could "pass" a quiz that wasn't recorded).
  - **Findings:** Moodle's embedded frame is about 630 px wide, so the course uses its compact layout (Exit in the top bar, lessons behind ☰). The test and the help article cover this. New help article: "Using CourseForge courses in Moodle".
  - **AICC deferred:** the committee dissolved in 2014, its cross-domain use case is covered by live packages and cmi5, there's no AICC LMS to verify against, and nobody has asked. Revisit if a customer's LMS accepts nothing else.
  - **Gates:** player Playwright 111 of 113. The two `visual: … desktop l1` baselines fail on one photo's pixels with or without this change (no player code changed since the last green run), so it's environmental and the baselines weren't touched. LMS harness 84, typecheck clean, player 147.9 KB.
- **Step 7 (v1 launch), first pass** (2026-11-03). Prod was promoted to `9337d21` (all of step 6) first.
  - **One-line install** (`deploy/selfhost/`): `install.sh` checks Docker, Compose and memory, generates the secrets into `.env` (mode 600, kept on re-runs), fetches `compose.yml` and the `Caddyfile`, pulls the images (or builds them from a checkout with `--source`), starts everything, waits for health, and prints the one-time setup link. Re-running it upgrades.
    - `--domain` gives automatic HTTPS (Caddy and Let's Encrypt); otherwise it serves plain HTTP at the machine's address. `--url`/`--port` cover running behind your own proxy.
    - The images are `ghcr.io/32bitcolor/courseforge-{studio,migrate,collab,renderer,player}`, built by `.github/workflows/release-images.yml` on `v*` tags or by hand. Nothing is published until a tag is pushed, and new GHCR packages start private.
    - **Verified on a throwaway Debian 13 Docker LXC** (115, destroyed afterwards). A source build, then `selfhost-smoke.e2e.mjs` passed 13 checks: setup, collab websocket, live MCP edit in the editor, uploads, renderer screenshot and PDF, SCORM export, Word import, `/demo`. An upgrade re-run kept the data, and the documented backup commands produced a database dump and an uploads archive.
  - **Fixes found on the way:**
    - The session cookie was always `Secure` in production, so plain-HTTP installs couldn't sign in. It now follows `PUBLIC_URL`.
    - The `migrate` image was the whole build stage. It's now a small stage with just the Prisma CLI and the migrations.
  - **Docs:** the public help centre is the docs site.
    - Self-hosting was rewritten around the installer: requirements, options, proxy setup, first run, upgrades, backup and restore, configuration and services. Troubleshooting gained a self-hosting section.
    - A new **Developers** section: the MCP tool reference, generated from the server's own registrations (52 model-visible tools with their inputs); the course format reference, generated from the Zod schema (course, lesson, and all 34 blocks' content fields); and architecture and contributing.
    - Code blocks in articles are now focusable (axe `scrollable-region-focusable`).
  - **Demo course:** *Meetings that matter* (`examples/showcase/`).
    - It's built through MCP by `apps/studio/scripts/build-showcase.mjs`, with validation and 0 checker findings, using only the bundled media.
    - Content: 5 lessons, 36 blocks covering 30 of the 34 block types (all except video, audio, embed and attachment, which need external media), the newer question kinds, a quiz, a glossary and a footnote.
    - The player image builds it into `/demo/tour/` (`build:tour`). It was reviewed at 1440 and 390 px. The README and Welcome link to it.
  - **README:** v1 status, the install command, and demo and docs links.
  - **Gates:** typecheck clean, unit 163, help 83, admin 39, mcp-app 18, mcp OK.
  - **Still the owner's call:** making the repository and the GHCR images public, the docs and demo domain (currently courseforge.lanternbay.net), and tagging v1.0.0.
- **Rise importer, real-export pass** (2026-11-04). The owner's own Rise xAPI export came back blank.
  - **Cause:** 2024+ Rise exports keep the course in `scormcontent/runtime-data.js` (`__jsonp("runtime-data.js","<base64>")`), which the importer didn't recognise. It then fell back to importing a stray HTML page as a document.
  - **Fixed and extended:**
    - The new form is read. SCORM, xAPI and cmi5 packages from other tools are refused with a clear message instead of producing a blank course.
    - Quiz lessons are kept, with passing score, attempts, shuffling and pass-to-continue. Rise's question-level `correct`/`corrects` win over stale per-answer flags. Fill-in and matching questions convert.
    - Sections are reported.
    - New blocks: subheadings, impact notes, tables (HTML to table block), Embedly-wrapped embeds unwrapped (YouTube/Vimeo become video blocks; Wistia, Navattic and Google Forms become embeds, the forms fixed-height), buttons, labeled graphics, image-with-text-aside (side kept), hero images as full-width, galleries, spacing dividers, and video, audio and attachment files.
    - Custom background colours map to the nearest surface.
    - Rise's large-font paragraphs become real headings, and all rich text goes through one cleaner to the safe subset.
  - **Studio:** imported video, audio and document files are stored as assets.
  - **Result:** the real course (29 Rise lessons, about 300 blocks) imports as 23 lessons and 4 quizzes, with only the 6 sections reported. It was reviewed in the exported player.
  - **Tests:** a synthetic 2024-format fixture with 6 new tests (the owner's course isn't in the repo). Unit 169, import e2e 21.
- **Sections, Continue in the editor, Button text** (2026-11-04, from the owner's Rise imports):
  - **Lesson sections:** `Lesson.section`, a heading that starts a group (like Rise's section rows). It's a property of the group's first lesson, not a lesson of its own, so numbering, navigation, progress, completion, LMS tracking and translation need no changes.
    - The player shows it in the menu (`.cf-lessons__section`, not a control), on the cover outline and in print.
    - Editor: the lesson ⋯ menu offers "Start a section here" and "Remove section heading"; double-click a heading to rename it; it moves with its lesson.
    - MCP: `section` on `create_course`, `add_lesson` and `update_lesson` (`""` removes it).
    - Rise sections import as the next lesson's section.
    - New `sections.spec.ts`: order, numbering unchanged, axe light, dark and phone.
  - **Continue in the editor:** the canvas showed a thin "Continue ▾" marker, so the block looked missing. It now draws the real button through a shared `ContinueButton` (one renderer, inert in the editor) with a note on what learners see. Rise's "complete the block above" option maps to `requireCompletion`.
  - **Button block text:** the single layout ignored `body` (only `stack` showed it), so imported Rise "Help Center" buttons lost their title and description. It now shows the optional heading and description beside the button, stacked on narrow screens, like Rise. Rise's bold first line plus a line break becomes the heading.
  - **Lists in the editor:** Tailwind's base styles removed bullets inside the editor canvas only. `.cf-prose` now sets its list markers explicitly.
  - **Gates:** unit 169, player Playwright 115 (all visual baselines pass), initial JS 148.0 KB; import 21, story 13, canvas 25, translations 25, help 83; mcp and studio-editor OK.
