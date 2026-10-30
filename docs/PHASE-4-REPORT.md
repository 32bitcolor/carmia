# Phase 4 report: LMS and Rise parity

**Status:** complete, deployed to dev (prod stays on Phase 0). Plan and step log: [`PHASE-4.md`](PHASE-4.md).

## Exit criterion

> SCORM Cloud passes for all formats; full Rise block parity.

**SCORM Cloud (2026-10-30): all three tested formats pass.** I used the owner's trial account, which allows 3 courses: SCORM 1.2, SCORM 2004 4th edition and cmi5. xAPI passed earlier against a real LRS. For each course, the same learner journey ran inside one registration: two lessons, fail the quiz, Exit, relaunch, resume ("Welcome back"), retry only the missed question, pass.

| Format | SCORM Cloud parser | After session 1 | After session 2 | Debug log |
|---|---|---|---|---|
| SCORM 1.2 | "Your manifest looks great!" | incomplete · failed · 50% | complete · passed · 100% | 0 failed calls; `entry` resume, `suspend_data` read back; `session_time` + `LMSFinish` |
| SCORM 2004 4th | "Your manifest looks great!" | complete · failed · 50% | complete · passed · 100% | 0 failed calls; `cmi.entry = resume`; Terminate with no navigation request; status rolls up |
| cmi5 | "Your manifest looks great!" | incomplete (moveOn = Passed) · failed · 50% | complete · passed · 100%, and SCORM Cloud issues "satisfied" | All statements accepted, in cmi5 order |

SCORM Cloud found three real bugs that the local tooling hadn't caught. Each is fixed, re-verified in SCORM Cloud, and now covered by the local harness:

1. **SCORM 2004 `adl.nav.request = suspendAll`** left the attempt open, so the course status never rolled up, and a learner who failed showed "unknown". The player now relies on `cmi.exit` alone; resume still works (`cmi.entry = resume`).
2. **cmi5: SCORM Cloud requires the AU to read the `cmi5LearnerPreferences` agent profile before any statement** (spec §11), and refused every statement otherwise. The player now reads it at launch. Results are also marked as reported only once the LRS accepts them; before, a refused "completed" was never retried.
3. **cmi5: on resume, the previous session's failure was re-sent.** That used up the session's one judgement, so a learner who came back and passed was never reported as passed. Failures are now reported once per score.

UX found in the same runs: small LMS windows show the compact layout, so Exit is now also in the top bar.

**Local conformance harness.** Stricter than a typical LMS; it runs on every change. `apps/studio/tests/lms.e2e.mjs` builds each package through the real studio and serves it in a mock LMS. A learner takes it end to end: two lessons, fail the quiz, exit, relaunch and resume, retry only the missed question, pass.

| Format | Verified against | Result |
|---|---|---|
| SCORM 1.2 | A strict runtime that checks call order, read-only and write-only elements, vocabularies, response formats (single-letter choices, `1.a,2.b` matching), CMI timespans and the 4,096-character suspend_data limit | All checks pass. failed/50 → suspend → resume → passed/100; 3 interactions; manifest lists every file |
| SCORM 2004 (4th) | The same runtime with 2004 rules: completion and success status, `[,]` / `[.]` delimiters, ISO durations, 2-decimal timestamps, `adl.nav.request` | All checks pass. completed + failed → passed; `progress_measure` 1.00; `exit` = normal at the end |
| xAPI | A **real LRS** (Yet Analytics SQL LRS, xAPI 1.0.3/2.0) | All checks pass. initialized → … → suspended / resumed → … → terminated; 3 answered statements with interaction definitions; course failed (0.5) then passed (1.0); registration and actor on every statement |
| cmi5 | The real LRS, with this script acting as the LMS; statements are checked against the cmi5 spec | All checks pass. See the rules below |

The cmi5 run checks every rule that applies to an AU (assignable unit):
- **Session order:** initialized first and terminated last in every session.
- **Judgements:** at most one passed or failed per session; exactly one passed and one completed per registration; no failed after passed.
- **Context:** moveOn category and a duration on passed, failed and completed. masteryScore is respected and reported in the context. The single-use fetch URL is called once.
- **Exit and reload:** Exit goes to the returnURL. A reload after terminated sends nothing. Browse mode records no result.

**Block parity.** There are now 28 block types, covering Rise's whole catalogue except block templates and the custom canvas block, which are deferred to Phase 5.

| Rise | CourseForge |
|---|---|
| Text, statement, note, quote (A–D, on image, **carousel**), list, image, gallery, divider/continue | ✓ (Phases 1–3, plus the quote carousel) |
| **Table**, **audio**, **embed**, **attachment**, **code snippet** | ✓ New |
| Accordion, tabs, process/timeline, flashcards, button | ✓ |
| **Labeled graphic**, **sorting** (unlimited categories, with feedback, which Rise lacks), **scenario** | ✓ New |
| Knowledge checks: multiple choice, multiple response, **fill-in**, **matching**, **draw from a bank** (+ **ordering**) | ✓ New kinds |
| **Chart** (bar / column / line / donut, with an accessible table) | ✓ New |
| **Code block** (sandboxed, completion message), **math** (LaTeX) | ✓ New |
| **Quiz lessons**, question banks | ✓ New, plus "retry only missed questions" (a top Rise complaint) |

## What was built

### Step 1: questions, quiz lessons, banks

- **Questions:** one shared model with five kinds. Each kind has a UI that works by keyboard and screen reader: ordering has move buttons as well as drag, and matching uses native selects.
- **Quiz lessons:** intro → one question at a time → animated score ring → review.
  - Settings: attempts, time limit, require pass, reveal policy, shuffling, retry missed only.
  - Questions can be written for the quiz and/or drawn at random from banks.
- **Studio:** a quiz editor, a banks editor, and a kind switch that fills in the new kind's fields.
- **Validator:** answer-key checks for every kind.
- **MCP:** quiz and bank tools.

### Step 2: tracking and packages

- **Player progress store:** one source of truth with status rules for Rise's four status pairs, compact suspend data and resume.
- **Adapters:** local, SCORM 1.2, SCORM 2004, xAPI and cmi5. Each loads only in packaged courses.
- **Packagers:** `imsmanifest.xml` (1.2 and 2004 4th edition), `tincan.xml` and `cmi5.xml`.
- **Studio:** an "Export for an LMS" dialog with the tracking settings saved on the course.
- **Learners:** an Exit button, a "Welcome back" greeting, and a review-mode notice.

### Step 3: remaining blocks

- **Eleven new block types plus the quote carousel**, all lazily loaded. Each was checked visually in light and dark and passes axe, and every interaction works by keyboard.
- **Studio:** audio and document uploads. Documents are always served as downloads in a sandbox, never inline.
- **Validator:** rules for each new block, including scenario dead ends, unreachable scenes and a missing ending.

### Step 4: PDF, review links, MCP

- **PDF:** the renderer prints the course in the player's print mode. Accordions, tabs and card backs are expanded, hotspot labels are listed, scenarios appear as a script, and quizzes become question sheets. A cover with contents, page numbers, A4 or Letter.
- **Review links:**
  - Each link is a snapshot, with an optional password and expiry. "Update to latest changes" republishes the snapshot to the same link.
  - Reviewers need no account: they give a name, then use comment pins on every block, threads and replies.
  - Posting is rate-limited, and comments require a reviewer session.
- **Editor:** a comments panel (open and resolved, reply, resolve, go to the block) and pins on the canvas while the panel is open.
- **MCP:** `create_review_link`, `list_review_comments`, `resolve_comment`, plus PDF and the LMS formats in `export_course`.

## Bugs found and fixed along the way

- **Exports used the database copy of the course, which lags live edits by seconds.** An export right after an edit, by a person or an AI, missed the edit. Exports now read the live document.
- **xAPI 2.0 LRSs refuse a bare `PUT` to an existing state document.** Resume state is now saved with `POST` (merge).
- **A failed SCORM learner was given a finished attempt** (`exit` ≠ suspend), so a retry would start from scratch in many LMSs.
- **cmi5:** a passed after a failed in the same session breaks spec §9.3. The pass is now reported at the next launch, and a reload never re-initializes a session.
- **Inspector "Add item" ignored list minimums** (a new table row with no cells failed validation). It's the same class of bug as Phase 1's "Add caption" error, and is now fixed generally.
- **Class collisions:** inner classes like `cf-table` collided with each block's outer `cf-<type>` class and restyled the band. Renamed.
- **Resolved comment threads used opacity,** which dropped text below AA. Caught by the axe check.

## Tests

| Gate | Result |
|---|---|
| Unit | 99 passing (grading, quiz draws, status rules, SCORM formats, suspend-data limits, validator, collab quiz/bank operations) |
| Typecheck | clean (12 packages) |
| Player Playwright | 83 passing: quizzes (grading, keyboard, retry missed, time limit, axe on every screen); new blocks (axe in light and dark, every interaction by keyboard, sandbox isolation); existing gates |
| Studio Playwright | 5 passing: the editor with all 28 blocks, the brand pages and the LMS dialog have zero axe violations |
| LMS conformance | `lms.e2e.mjs`: all checks pass for SCORM 1.2, SCORM 2004, xAPI and cmi5 |
| End to end | `quiz.e2e.mjs`, `review.e2e.mjs` (13/13, including the PDF), `brand.e2e.mjs`, `mcp.e2e.mjs`: all pass |
| Player budget | 142.6 KB of 150 KB initial JS. The sample course data and embed mode now load lazily, as do every new block and gallery/button/video |

## Still to do

- **SCORM Cloud:** done for SCORM 1.2, SCORM 2004 and cmi5 (above). xAPI-in-SCORM-Cloud wasn't tested (trial limit of 3 courses); xAPI passed against SQL LRS.
- **Real LMSs** (Moodle, Canvas, Cornerstone, Workday) are untested.
- **Deferred to Phase 5:** block templates, the custom canvas block, scrollytelling, interactive video, live (connected) packages, and an AICC export.
- **MCP media:** agents can't yet upload audio or attachment files (only images, by URL).
