# Phase 4: LMS and Rise parity

**Exit criterion (plan §2.11):** SCORM 1.2, SCORM 2004, xAPI and cmi5 packages pass in a real LMS / LRS, and full Rise block parity.

## Steps

### Step 1: Questions and quiz lessons

- One shared `Question` model (`packages/schema/src/questions.ts`) with these kinds:
  - single and multiple choice (per-choice feedback)
  - fill-in (accepted answers, optional case sensitivity)
  - matching (up to 10 pairs, text or image prompts)
  - ordering
- The knowledge-check block uses it. It can also draw a random question from a bank.
- **Quiz lessons** (`lesson.type = "quiz"`):
  - Settings: passing score, attempts, shuffle questions/answers, time limit, answer reveal policy, **retry only missed questions**.
  - Questions are written inline and/or drawn at random from course **question banks**.
  - Learner experience: intro → one question at a time with progress → results with an animated score, pass/fail, answer review, retry.
- Studio: lesson type, quiz settings, question editor, banks. MCP gains quiz and bank tools.

### Step 2: Tracking and LMS packages

- A player progress store as the single source of truth: lessons viewed/completed, block completions, quiz attempts, question responses, bookmark. Course `tracking` settings:
  - complete by % of lessons or by a quiz
  - status pair (passed/incomplete, passed/failed, completed/incomplete, completed/failed)
  - reset on relaunch
  - exit link
- LMS adapters, loaded only in packaged builds:
  - **SCORM 1.2:** `API`; compact suspend data under 4 KB; score; interactions; `lesson_location`
  - **SCORM 2004 4th edition:** `API_1484_11`; completion/success status; `progress_measure`; scaled score; interactions; objectives
  - **xAPI:** TinCan launch; statements for course, lessons, questions and quizzes; state API for resume
  - **cmi5:** fetch the auth token; `LMS.LaunchData`; cmi5-defined statements in order (initialized → completed/passed/failed → terminated) with the context template; `moveOn`
- Packagers in the studio: `imsmanifest.xml` (1.2 / 2004), `tincan.xml`, `cmi5.xml`, all built on the web export.
- **Verification:**
  - A Playwright LMS harness that implements both SCORM APIs strictly and records every call.
  - A real LRS (SQL LRS) for xAPI and cmi5, with the statements checked against the cmi5 rules.
  - SCORM Cloud with the owner's account when available.

### Step 3: Remaining Tier-1 blocks

- **Text:** table (sortable, sticky header).
- **Quote:** carousel.
- **Media:** audio, embed, attachment, code snippet.
- **Interactive:** labeled graphic, sorting activity (unlimited categories, with feedback), scenario (branching).
- **Data and code:** chart (bar/line/pie, animated, with an accessible table), code block (sandboxed HTML/CSS/JS with completion), math (KaTeX).
- Heavy blocks load as lazy chunks so the player stays inside its 150 KB budget.

### Step 4: PDF export, review links, MCP

- **PDF export** through the renderer, using a print mode that expands every interaction.
- **Review links:** a snapshot, an optional password and expiry. Reviewers pin comments to blocks without an account. Comments appear in the editor, where they can be resolved and replied to.
- **MCP:** `export_course` formats (scorm12 / scorm2004 / xapi / cmi5 / pdf), `create_review_link`, `list_review_comments`, `resolve_comment`.

## Progress

- **Step 1 done** (2026-10-30). Delivered:
  - **Questions:** five kinds in one shared model (`packages/schema/src/questions.ts`), grading in `packages/blocks/src/questions.ts`, and an answering UI shared by knowledge checks and quizzes.
  - **Quiz lessons:** intro → questions → animated results → review, plus retry-missed, attempts, time limit, `requirePass`, and draws from question banks.
  - **Studio:** a quiz editor and a banks editor, and a kind switch that fills in the fields the new kind needs.
  - **Validator:** checks quizzes and banks.
  - **MCP:** `get_question_schema`, `update_quiz`, `create_question_bank`, `update_question_bank`; `create_course` and `add_lesson` accept quiz lessons and banks.
  - **Player:** the knowledge-check block and quiz view load lazily, keeping initial JS at 146.8 KB of 150 KB.
  - **Tests:** `apps/player/tests/quiz.spec.ts` (grading, keyboard ordering, pass / retry-missed / time limit, axe on every quiz screen) and `apps/studio/tests/quiz.e2e.mjs`.
  - **Behaviour change:** a wrong knowledge-check answer no longer reveals the key while "Try again" is offered.
- **Step 2 done** (2026-10-30). Delivered:
  - **Player tracking core** (`apps/player/src/lms/`): one progress store, status rules for the four status pairs, compact suspend data, and adapters for local storage, SCORM 1.2, SCORM 2004, xAPI and cmi5. Each adapter loads only in packaged courses.
  - **Packages:** `imsmanifest.xml` (1.2 / 2004 4th edition), `tincan.xml` and `cmi5.xml`, all built on the web export.
  - **Studio:** an "Export for an LMS" dialog, with the tracking settings saved on the course. MCP gets `export_course` formats and `update_course` tracking.
  - **Conformance:** `apps/studio/tests/lms.e2e.mjs`.
    - A strict SCORM runtime checks call order, read-only and write-only elements, vocabularies, response formats and lengths.
    - A real LRS (SQL LRS) receives the xAPI and cmi5 statements, which are then checked against the cmi5 rules (spec §9.3: one judgement per session, moveOn and masteryScore, the context template and categories, the single-use fetch).
    - The learner fails, exits, resumes, retries the missed question and passes in every format. All checks pass.
  - **Fixes found along the way:**
    - Exports now read the live document; the database copy lags edits by seconds.
    - State documents are saved with POST, because xAPI 2.0 LRSs refuse a bare PUT.
    - A failed learner keeps a suspended attempt.
    - cmi5 reloads never re-initialize a session.
  - **SCORM Cloud (done later the same day):** SCORM 1.2, SCORM 2004 and cmi5 pass; it found three bugs, all fixed (see PHASE-4-REPORT.md).
- **Step 3 done** (2026-10-30). 11 new block types (28 in total):
  - table (sortable, sticky header, numeric alignment)
  - chart (bar / column / line / donut, animated, with a data table)
  - audio (custom accessible player, transcript), embed (sandboxed), attachment (document uploads), code snippet (highlight.js, copy)
  - labeled graphic (keyboard markers, drag to place in the editor), sorting activity (drag or keyboard, check, retry the wrong ones), scenario (branching, feedback, endings)
  - code block (sandboxed HTML/CSS/JS with a completion message that opens Continue gates), math (KaTeX → MathML, no font payload)
  - plus the quote carousel variant

  Every new block, plus gallery, button and video, loads lazily, keeping initial JS at 148.7 KB.

  Also in this step:
  - **Validator:** rules for each new block, including scenario links, unreachable scenes and a missing ending.
  - **Studio:** audio and document uploads (documents always download, sandboxed), and code fields as monospace text areas.
  - **Inspector fix:** "Add item" now honours a list's minimum (a new table row gets a cell).
  - **Tests:** `apps/player/tests/blocks-p4.spec.ts` (axe in light and dark, keyboard paths for every interaction, sandbox isolation), and the studio's every-block editor axe test now covers all 28 blocks.
- **Step 4 done** (2026-10-30). Delivered:
  - **PDF export:** the renderer drives the player's print mode. Every interaction is shown expanded, quizzes are listed, and the PDF has a cover with contents and page numbers.
  - **Review links:** a snapshot, an optional password and expiry, and an encrypted token so the link can be copied again. Reviewers need no account: name, then comment pins on every block, threads and replies.
  - **Editor:** a comments panel (open and resolved, reply, resolve, go to block) and a Share dialog.
  - **MCP:** `create_review_link`, `list_review_comments`, `resolve_comment`, and `export_course` pdf.
  - **Player:** embed mode and the sample course data load lazily; initial JS is 142.6 KB.
  - **Tests:** `apps/studio/tests/review.e2e.mjs`, 13 checks including axe on the gate, the room and the panel.
