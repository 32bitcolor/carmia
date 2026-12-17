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
| Blocks and block settings | ~99% | Every Rise block and variant exists. F1–F3 (Tier 1) and the scenario start card and chat style (Tier 2) are done; F6 checked 2026-12-16: no gap |
| Quizzes and knowledge checks | 100%+ | All Rise quiz keys map (passingScore, retryCount, revealAnswers, passToContinue, continueType, answer colours, shuffle/randomise, skip lessons if passed, timer + display, allowAnswerChanges). CF has 9 question kinds vs 4 |
| Theme, cover, navigation, lesson headers | 100% | All 40 Rise `theme` keys map, plus several authors, a per-lesson author and the overlay-menu image (Tier 2) |
| Authoring workflow | ~95% | Snapshots, find/replace, manage blocks, templates, paste list, eyedropper and lesson links are all done |
| Custom block / canvas | ~95% | Shapes, lines, gradients, media, interactivity, per-device layouts (C6) and a 32-layout gallery are done (2026-12-15). Rise has ~60 layouts |
| LMS publishing | 100% of what we need | SCORM 2004 2nd/3rd/4th editions are done (Tier 1). AICC dropped by decision 2026-12-16: SCORM 1.2/2004, xAPI and cmi5 cover modern LMSs |
| Review and collaboration | ~98% | Versions, email review requests with due dates and reminders, comment export and comments off are all done (Tiers 1–2). File review (video, PDF, image) built 2026-12-16 |
| Sharing and analytics | ~90% | Share links with a guestbook, view tracking and results, and a cross-course Analytics page (L5, built 2026-12-15). No AI insights beyond MCP |
| Course types | ~80% | Course, Microlearning and Training Deck (built 2026-12-15). Guide cancelled; deck "Presented live" analytics built 2026-12-16 |
| Learner AI | Out of scope | AI Tutor dropped by decision 2026-12-16 |
| Authoring AI | ➖ | MCP-first by design. Per-course **Source content** is done (Tier 2): agents read it with `get_source_content` |

Weighted for how the JCU team actually works (authoring, then review, then LMS), overall parity was roughly
**88–90%** at review time; with Tiers 1 and 2 built it is roughly **93–94%**. What's left is Tier 3: sharing and
analytics, Training Deck, the per-device canvas, and the AI Tutor.

## New findings (not in the 2026-12-06 analysis)

### Field-level block gaps (from Rise's `settings` keys)
| # | Rise key | Where | CourseForge |
|---|---|---|---|
| F1 | `imageSize` | Image "text aside" (image & text): image takes a small, medium or large share | fixed split; only `imageSide` |
| F2 | `showBorder` | Embed: border around the frame | none |
| F3 | `zoomOnClick` on panel media | Tabs, accordion, process (and labeled-graphic) item images open full screen | zoom exists on image/gallery only |
| F4 | `authors[]` / `selectedAuthorId` | Several course authors, and a per-lesson author shown in the header | one `course.author` |
| F5 | `navigationOverlayImage(+Alpha, Color)` | Background image behind the overlay menu | overlay menu has no image |
| F6 | `attachedToNextBlock` in scroll mode | Checked in Rise 2026-12-16: a scroll-mode block's Format panel offers only padding (S, M, L or custom, top-and-bottom or bottom) and seeking; Connect exists only for stepped lessons | ✅ No gap: our `paddingTop`/`paddingBottom` take theme steps or 0–200 px (so blocks butt together in scroll mode), and `joinNext` is Connect for step pacing and decks |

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

**Built 2026-12-09, on prod at `2591e2c`:** `tracking.scormEdition` (4th/3rd/2nd; manifest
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

**Built 2026-12-09 (uncommitted at time of writing), all five items:**
- **Review versions**: `ReviewVersion` table (migration `20261209140000_review_versions`, backfills version 1),
  *Publish latest changes as version N*, a version picker in the reviewer room (`?v=N`, older versions read
  only), each comment keeps its version (Thread, CSV). MCP `update_review_link`.
- **Review requests**: `ReviewRequest` (migration `20261209160000_review_requests`): per-person invite links
  emailed with a message and due date (or copyable when the server has no SMTP), the invite fills in the
  reviewer's email, statuses Invited / Reviewing / Done / Overdue with comment counts, *I'm done reviewing*
  (notifies the requester and owner), a reminder email the day before the due date and a one-time overdue
  notice (scheduler), withdraw. New notification kind `review-progress`. MCP `request_review`,
  `list_review_requests`. Tests: `review-requests.e2e.mjs` (needs `tests/mock-notify.mjs`).
- **F4/F5**: `course.authors[]` + `lesson.authorId` ("main" or an author id), joined with `Intl.ListFormat`
  and stacked photos; `navigation.overlayImage` + `overlayWash` (dark/light, 75–100%) on the full-screen menu.
  Design panel + per-lesson picker; importer maps `authors[]`, `selectedAuthorId`, `navigationOverlayImage*`.
  Tests: `authors-menu.spec.ts` (player), `authors-menu.e2e.mjs`, MCP parity.
- **B10**: `scenario.intro` (start card) and the `chat` variant (portrait + transcript, the learner's replies
  on the right). The feedback bubble now takes focus too (it didn't before, in either style). The importer reads
  `startCard` and a chat style setting, **but these Rise field names are guesses: check them against a real
  export.** Tests: `scenario-chat.spec.ts`.
- **Source content**: `SourceFile` (migration `20261209180000_source_content`), private storage
  (`SOURCE_DIR`, new `sources` volume, never under `/assets`), text from Word/PowerPoint/PDF/Rise/Excel/CSV/
  text/HTML/captions, an editor dialog (add, read, download, remove), MCP `list_source_content`,
  `get_source_content` (paged), `add_source_content`. Tests: `source-content.e2e.mjs`.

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
9. **L5 Share links + Analytics** ✅ built 2026-12-15 (`/s/<token>`, Export → Share link…, results + CSV, `/analytics`, 6 MCP tools incl. `get_share_results`; help `share-links.md`; `tests/share-links.e2e.mjs`): public share with optional guestbook, view/session tracking,
   per-learner progress, expected audience, plus an org Analytics page across courses, live packages and survey
   and quiz results. ~1 week.
10. **C6 responsive canvas** + **canvas template gallery** ✅ built 2026-12-15: per-element tablet/phone frames + hide, per-layout shape, Desktop/Tablet/Phone switch in the canvas editor, auto stacked phone layout, per-layout off-canvas and text-on-picture checks, update_canvas tablet_layout/phone_layout; gallery of 32 layouts in 8 categories with live themed previews (Add block → Custom canvas). Was: (specced) + canvas template gallery from 8 to ~30 layouts in Rise's categories. **2026-12-16:** grown to 86 layouts in Rise's 13 categories (Introduction, Core concept, Comparison, Diagram, Conversation, Prompt, Interactive, Testimonial, Persona, Organization, Mixed media, Audio guide, Presenter video), with an equivalent for each of the 62 templates in Rise's custom-block gallery (checked in Rise 2026-12-16; avatar videos map to presenter videos using our sample clips)
    (Comparisons, Conversations, Prompts, Testimonials, Diagrams…). 3–4 days.
11. **Training Deck format** ✅ built 2026-12-15 (player `Deck.tsx`: 16:9 slides, presenter window with notes/next/timer, slide list, swipe, PDF one slide per page; studio template, Design format, speaker notes, slide labels, Present; MCP format + notes; Rise `presentation` + PowerPoint "as a deck" import; help `training-decks.md`; tests `apps/player/tests/deck.spec.ts`, `apps/studio/tests/deck.e2e.mjs`). **2026-12-16:** Rise's "Presented in live sessions" built as Analytics → Presented live (DeckPresentation; the Present button opens the deck with `?present=`, which reports slides shown, length and presenter view). Was: slide-template blocks shown one per screen at 16:9, presenter
    view (notes, next slide, timer) in a second window, PDF export of slides, the same tracking off. Builds on
    step pacing (`navigation.blocks: "step"`). The importer maps Rise `presentation`. ~1 week.

### After Tier 3 (2026-12-16)
16. **File review** ✅ built 2026-12-16: share a video, PDF or image on its own (In review → Review a file), comments anchored at a video moment or pinned to a PDF page or image, versions, link rules, CSV export, 7 MCP tools; help `file-review.md`; `tests/file-review.e2e.mjs` (49 checks).

### Tier 4: needs a decision or an outside account
12. **P2 AI Tutor**: needs a provider (an OpenAI-compatible endpoint like narration, or the Anthropic API),
    who pays, and the learner-data policy.
13. **AICC**: dropped by decision 2026-12-16. Legacy, and SCORM 1.2 covers the LMSs that still accept it.
14. **Rise survey import** ✅ 2026-12-16: checked against a real Rise web export (all six question types: `LINEAR_SCALE`, `RATING`, `MULTIPLE_CHOICE`, `MULTIPLE_RESPONSE`, `SHORT_RESPONSE`, `LONG_RESPONSE`, plus `isRequired`, scale end labels, sentiment `labels`). Imports as a real survey block, not knowledge checks; sentiment questions gained `faces` (2–5) and `labels` so Rise's 3-face Bad/Fair/Great survives.
15. **LTI 1.3 (beyond Rise)** ✅ 2026-12-17: CourseForge is an LTI 1.3 Advantage tool. Owners connect an LMS with a one-time dynamic-registration link (or by hand) in Admin → LMS connections; authors offer a course from Export → LMS link (LTI); instructors add it with deep linking; learners launch it in the LMS (progress kept server-side, so it follows them across devices) and grades go back through AGS. Verified against Moodle 5 by `apps/studio/tests/lti.e2e.mjs`.
14. **Guide**: cancelled 2026-12-05 (needs screen-recording ingest + transcription).
15. **Reach 360 / Thinkific**: ➖, proprietary destinations.

## Method notes
- Rise keys were collected with a script over `runtime-data.js` (base64 JSON in `__jsonp`), grouped by
  `(type, family, variant)`. Re-run it on any new export to catch new keys.
- Live Rise was browsed read-only on the owner's throwaway course. Note: Publish → **PDF** starts a publish
  immediately (no options dialog).
