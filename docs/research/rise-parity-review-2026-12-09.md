# Rise 360 ↔ CourseForge parity review (2026-12-09)

Follows `rise-gap-analysis-2026-12.md` (2026-12-06). That pass compared features breadth-first. This one goes
field by field, using three sources:

1. **Rise's own data model.** The JCU xAPI export (`intro-to-software-management-jcu-xapi-*.zip`,
   `runtime-data.js`) was decoded. Every course, theme, lesson, quiz and block `settings` key Rise stores was
   listed and checked against `packages/schema`.
2. **Live Rise (read only).** Course Settings (Source content, AI Tutor, Translations, Labels, Collaborators),
   the Publish menu and the LMS dialog incl. *More settings*, Analytics, and Review 360 (versions, the
   request-review dialog, the comment menu).
3. **CourseForge `main@893c7e1`.** Schema, Prisma models, `lms-export.ts`, `reviews.ts` and the importer.

## Verdict

**Single-course authoring, the learner player, quizzes and LMS tracking are at parity or better.**
For an author building one course alone in CourseForge, nothing in Rise is missing that a JCU course uses.
The gaps that remain sit *around* the course: reviewer workflow, sharing and analytics, the per-device canvas,
and newer Rise content types (Training Deck, Guide, AI Tutor).

| Area | Parity | Notes |
|---|---|---|
| Blocks and block settings | ~97% | Every Rise block and variant exists. 4 small per-block settings are missing (below) |
| Quizzes and knowledge checks | 100%+ | All Rise quiz keys map (passingScore, retryCount, revealAnswers, passToContinue, continueType, answer colours, shuffle/randomise, skip lessons if passed, timer + display, allowAnswerChanges). CF has 9 question kinds vs 4 |
| Theme, cover, navigation, lesson headers | ~99% | All 40 Rise `theme` keys map. The overlay-menu background image is the only partial |
| Authoring workflow | ~95% | Snapshots, find/replace, manage blocks, templates, paste list, eyedropper and lesson links are all done |
| Custom block / canvas | ~80% | Shapes, lines, gradients, media and interactivity are done. Missing: responsive containers, per-device tweaks (C6), and the template count (8 vs ~60) |
| LMS publishing | ~92% | Missing: SCORM 2004 **2nd/3rd** edition (CF exports 4th only) and AICC |
| Review and collaboration | ~65% | No review **versions**, no email **review requests** with a due date, no comment export, no comment on/off |
| Sharing and analytics | ~35% | No Quick Share with view tracking or a guestbook, and no cross-course Analytics dashboard (L5) |
| Course types | ~50% | Course + Microlearning only. **Training Deck** (responsive slide deck, presented live, PDF) and Guide are missing |
| Learner AI | 0% | AI Tutor (P2) still waits on a provider decision |
| Authoring AI | ➖ | MCP-first by design. Rise's per-course **Source content** (reference docs for the AI) has no CF equivalent yet |

Weighted for how the JCU team actually works (authoring, then review, then LMS), overall parity is roughly
**88–90%**.

## New findings (not in the 2026-12-06 analysis)

### Field-level block gaps (from Rise's `settings` keys)
| # | Rise key | Where | CourseForge |
|---|---|---|---|
| F1 | `imageSize` | Image "text aside" (image & text): image takes a small, medium or large share | fixed split; only `imageSide` |
| F2 | `showBorder` | Embed: border around the frame | none |
| F3 | `zoomOnClick` on panel media | Tabs, accordion, process (and labeled-graphic) item images open full screen | zoom exists on image/gallery only |
| F4 | `authors[]` / `selectedAuthorId` | Several course authors, and a per-lesson author shown in the header | one `course.author` |
| F5 | `navigationOverlayImage(+Alpha, Color)` | Background image behind the overlay menu | overlay menu has no image |
| F6 | `attachedToNextBlock` in scroll mode | Two blocks join visually with no gap (not only in step pacing) | `joinNext` only affects step pacing (verify the renderer) |

Checked and **already present**: block audio position (`Narration.position`), padding linked/custom, entrance
animation per block, hero/text-on-image overlay opacity, labeled-graphic marker colour and width (`style.width`),
the quiz answer colours, `continueType`, `skipLessonsIfPassed`, `loadOnlyInLMS`, `hideLmsUi`, Exit course
link, completion %, the reporting pairs, and reset learner data.

### Review 360
Rise: each review item keeps **published versions** (Current / Version 1…, with who and when); **Request
Review** (reviewer emails, a rich-text message, a due date); a comment menu with *Mark all as read*, *Show
resolved*, *Disable comments*, *Project notifications* and *Export comments*. Review also accepts uploaded
files (video, PDF), not only courses.

CourseForge: review links (password, expiry, *Update to latest* replaces the snapshot), threaded comments with
status, and an in-app notification on each comment. Missing: version history per link, email requests with a
due date, comment export, and disabling comments.

### Publishing
Rise's LMS formats are SCORM 1.2 · SCORM 2004 **2nd / 3rd / 4th** · AICC · xAPI · cmi5. Some older LMSs
(and some Cornerstone or SuccessFactors tenants) need 3rd edition. PDF publish has no options; it queues a job
and emails the author.

### Course settings
- **Source content**: per-course reference files (docx, pdf, pptx, xlsx, transcripts, audio/video, `.story`;
  up to 1 GB) that the AI assistant draws on, shared with the course's collaborators.
- **AI Tutor**: on/off, button text and image, with disclosure text.
- **Collaborators**: invite, remove, transfer ownership. CF has this (course sharing + transfer).

### Content types
Rise's player knows `onePage`, `guide`, `presentation` (shown as **Training Deck**), `video` and `scenario`.
Training Deck is an AI-generated deck of responsive slide templates. Authors edit it like a course, present it
live (Analytics has a "Presented in live sessions" table), export it to PDF and translate it. CourseForge's
importer already labels `presentation` as "Training Deck", but has no format for it.

## Prioritised plan

The ranking puts first what JCU authors hit during migration and review, then what's cheap, then the big
features. Each item follows CLAUDE.md: one renderer, tokens only, contrast solved, axe + keyboard + visual
baselines, MCP round-trip, and the Rise importer keeps the field.

### Tier 1: quick parity fixes (≈1.5 days total)

**Built 2026-12-09 (uncommitted at time of writing):** `tracking.scormEdition` (4th/3rd/2nd; manifest
`schemaversion` + 4,000-char suspend cap for 2nd/3rd; LMS dialog picker; MCP `update_course`); `imageSize` on
image-text, `border` on embed (default on, Rise import maps `showBorder: false`), `zoom` on accordion, tabs,
process and labeled graphic (shared `ZoomImg` + lightbox); comment CSV export (editor download, `GET
/api/courses/:id/comments?format=csv`, MCP `list_review_comments format: "csv"`) and per-link comments off
(`ReviewLink.commentsOff`, migration `20261209120000_review_comments_off`, Share dialog toggle, reviewer room
read-only, MCP `set_review_comments`). *Show resolved* and *Mark all as read* already existed (comments panel
filter, notifications page). Tests: `lms-export.test.ts`, importer test, `apps/player/tests/parity-review.spec.ts`,
extended `review.e2e.mjs` and `lms.e2e.mjs`.
1. **SCORM 2004 2nd/3rd edition** export option (manifest schema + metadata differences). ½ day, plus a SCORM
   Cloud re-check if a trial slot is available (all 3 were used; otherwise use the local strict mock).
2. **F1–F3**: `imageSize` (S/M/L) on image-text, `border` on embed, `zoom` on tabs/accordion/process/marker
   media (reuse the image lightbox). Importer maps `imageSize`, `showBorder` and `zoomOnClick`. ½ day.
3. **Review comment tools**: CSV/Markdown export, per-link *comments off*, *show resolved* toggle, mark all
   read. MCP: `list_review_comments` gains `format: "csv"`. ½ day.

### Tier 2: reviewer workflow and authoring polish (≈4 days)
4. **Review versions**: *Update to latest* stores a new version instead of replacing the snapshot.
   Reviewers pick a version, and comments keep the version they were made on. 1 day.
5. **Review requests**: invite reviewers by email (message + due date), a reminder on the due date, a "review
   requested" notification, and a status per reviewer. Uses the existing `notify` + scheduler. 1 day.
6. **F4 multiple authors** (+ per-lesson author) and **F5 overlay-menu image**. ½ day.
7. **B10 scenario start card + chat style** (already specced). 1 day.
8. **Course source content** (the MCP-first answer to Rise's AI Source content): upload reference files to a
   course (reuse the importers to extract text), list them in the editor, and expose them to agents via MCP
   (`list_source_content`, `get_source_content`) so Claude/ChatGPT build from them. ½–1 day.

### Tier 3: large features (≈2–3 weeks)
9. **L5 Share links + Analytics** (specced): public share with optional guestbook, view/session tracking,
   per-learner progress, expected audience, plus an org Analytics page across courses, live packages and survey
   and quiz results. ~1 week.
10. **C6 responsive canvas** (specced) + **canvas template gallery** from 8 to ~30 layouts in Rise's categories
    (Comparisons, Conversations, Prompts, Testimonials, Diagrams…). 3–4 days.
11. **Training Deck format** (`format: "deck"`): slide-template blocks shown one per screen at 16:9, presenter
    view (notes, next slide, timer) in a second window, PDF export of slides, the same tracking off. Builds on
    step pacing (`navigation.blocks: "step"`). The importer maps Rise `presentation`. ~1 week.

### Tier 4: needs a decision or an outside account
12. **P2 AI Tutor**: needs a provider (an OpenAI-compatible endpoint like narration, or the Anthropic API),
    who pays, and the learner-data policy.
13. **AICC**: legacy. Build it only if a target LMS requires it.
14. **Guide**: cancelled 2026-12-05 (needs screen-recording ingest + transcription).
15. **Reach 360 / Thinkific**: ➖, proprietary destinations.

## Method notes
- Rise keys were collected with a script over `runtime-data.js` (base64 JSON in `__jsonp`), grouped by
  `(type, family, variant)`. Re-run it on any new export to catch new keys.
- Live Rise was browsed read-only on the owner's throwaway course. Note: Publish → **PDF** starts a publish
  immediately (no options dialog).
