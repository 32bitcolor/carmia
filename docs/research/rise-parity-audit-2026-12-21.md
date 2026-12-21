# Rise parity audit: 2026-12-21

Sources for this pass:
- **Rise 360 version history.** The support article was last updated 2026-12-18: https://www.articulatesupport.com/article/Rise-Version-History. Every entry from October through December 18 was read.
- **A view-only walk through Rise in Chrome.** Nothing was created, edited, saved or published. Pages visited:
  - Library: Create new, and Labs.
  - Settings: Format presets (every tab of the Course preset), Integrations and Glossaries.
  - An existing course: Publish menu, Publish → LMS (including More settings), Course settings, Labs panel, and Translate.
  - Analytics.
- **Articulate Localization docs** on multi-language publishing: https://www.articulatesupport.com/article/Articulate-Localization-Publish-Multi-Language-Rise-360-Courses

Each item was checked against Carmia at main@4d18259.

Earlier audits: `rise-parity-audit-2026-12-17.md` (its 9 core gaps have all shipped), `rise-catalog-2026-12.md` and `rise-parity-review-2026-12-09.md`.

## Unchanged since 2026-12-17 (parity holds)

- **Block library and quizzes.** The version history adds no new block types or quiz options after 2026-12-17. The Dec 17 "deeper AI insights" on quizzes are AI over data that Carmia already exposes: Question results plus `get_question_results` (`docs/help/question-results.md`).
- **Labs** (Library → Labs: 0 of 4, and the course's Labs panel) lists the same four experiments:
  - Connected source alerts and Adapt for another audience: optional or AI, as before.
  - Drag-and-drop media and Block defaults: shipped in Carmia.
- **Format presets** (Settings → Format presets (Beta)):
  - Only **Course** can be edited. Microlearning, Guide, Interactive video, Scenario, Quick reference and Training deck all say "Coming soon".
  - The Course preset has five tabs:
    - Theme: Rise, Apex or Horizon.
    - Cover page: 8 layouts, Logo size Small/Medium/Large, and a Start/Resume button.
    - Navigation:
      - Type: Sidebar, Compact or Overlay.
      - On/off switches for Navigation, Restrict navigation, Search, Marking lessons complete and Video playback speed.
      - Progress indicator style: Theme default, Circular fill or Incomplete/Complete.
      - Buttons: Previous/next lesson buttons (Full width or Floating), with a color scheme of Gray, Dark, Theme tint or Theme.
    - Lesson headers.
    - Blocks: entrance animations.
  - Permissions.
  - Carmia covers all of this, for three formats (`packages/schema/src/presets.ts`, `docs/help/format-presets.md`).
- **Publish → LMS** (More settings): the same options as before:
  - SCORM 1.2/2004 2nd–4th, xAPI and cmi5. AICC was dropped by decision.
  - Completion by percentage, quiz or Storyline block.
  - Passed/Complete reporting, exit link and hide cover page.
  - Reset learner progress, and Only load in LMS.
  - Carmia has all of these in `LmsExportDialog.tsx` and `Tracking` (`packages/schema/src/course.ts`). "Allow usage data collection" is Articulate's own telemetry, so it isn't counted.
- **Publish menu:** Quick Share, Reach 360, Thinkific, LMS, Web and PDF. Reach 360 is Articulate's own LMS. Thinkific is still optional.
- **Dec 3–10 items, all present in Carmia:**
  - Optimized or original images.
  - Quick Share expected audience (`expected_audience`, `app/courses/[id]/shares/[shareId]/page.tsx`).
  - Per-question KC metrics.
  - Live deck checkpoints (`/join`).
  - Format presets.
  - Custom attachment file name.
  - LMS "Reset learner progress".
- **Dec 8 fix (resuming at a deleted lesson):** in Carmia a saved location that no longer exists falls back to the first incomplete lesson or the cover (`apps/player/src/App.tsx` `parseHash` / `resumeAt`). There is no blank page.
- **Nov–Oct items, all present in Carmia:**
  - Custom-block reflow and click-to-reveal: canvas phone/tablet layouts and triggers.
  - Training deck PDF, plus a presenter timer (`Deck.tsx`).
  - Divider and numbered-divider color (`DividerBlock.color`).
  - Guestbook completion % per learner.
  - Share links that keep learner progress.
  - Paste-list for answer choices.
  - Manage blocks: select all, and one background for many blocks.
  - Scenario start card and chat style (`docs/help/scenarios.md`).
  - Lesson links.
  - Compressed LMS state.
- **Analytics:** totals across all content, and "Presented in live sessions", both match `/analytics`.

## Gaps

| # | Rise feature | Where in Rise | Carmia today | Size |
|---|---|---|---|---|
| 1 | **Multi-language publishing.** One LMS package, web export or Quick Share link holds every translation. Learners choose a language at launch, and the choice is saved with their progress. Thinkific gets the same (Dec 9). | Translate → Course Stack (seen in the Translate view); [Publish multi-language courses](https://www.articulatesupport.com/article/Articulate-Localization-Publish-Multi-Language-Rise-360-Courses); version history 2026-12-09 | A translation is a separate course (`docs/help/translation.md`). Each language needs its own export, share link or live package. There's no language picker and no combined package (nothing in `lib/lms-export.ts`, `lib/share-links.ts` or the player). | M–L |
| 2 | **Separate accessibility (focus) order for custom-block objects.** One panel sets both the visual (layer) order and the screen-reader order. | Version history 2026-12-17 ("visual order and accessibility order … from one panel"). Not opened in the app. | The canvas has a Layers list for visual order (`docs/help/canvas.md`). Screen-reader order is always worked out from position, top to bottom then left to right (`readingOrder()` in `packages/schema/src/canvas.ts`), and the author can't change it. | S–M |
| 3 | **Copy and paste blocks with the keyboard, and between courses.** Ctrl/Cmd+C and V for blocks; decks got it on Nov 9. Manage Blocks has a bulk Copy that can be pasted into another course. | Version history 2026-11-09 and 2026-10-05; catalog "multi-block copy between courses" | Manage blocks → **Copy to…** only lists lessons in the same course (`ManageBlocksBar.tsx`). There's no block clipboard and no Ctrl+C/V for blocks (shortcut table in `docs/help/editor-basics.md`). Reusing blocks in another course means **Save as template** first. | S–M |
| 4 | **One-slide-at-a-time deck editor** with the speaker notes always visible, and a resizable notes field. | Version history 2026-10-27 and 2026-11-09 (resizable notes). Not opened in the app. | Decks are edited as the normal stacked lesson, with a "slide N" label on each block. Notes are in the Inspector under the block's content (`docs/help/training-decks.md`). There's no slide view. | M |
| 5 | **Quick Share password of at least 8 characters.** | Version history 2026-12-08 | Share links accept 4–200 characters (`lib/share-links.ts:39`, `ShareLinkDialog.tsx` `minLength={4}`, MCP `delivery.ts` `min(4)`). | S |
| 6 | **Analytics opt-out notice.** Learners who reject the Analytics cookie aren't logged, and are told so (in live deck sessions). | Version history 2026-12-18 | Share links, live packages and `/join` log anonymous answers with no opt-out and no notice. No consent code was found in `apps/player/src` or `app/join`. | S |
| 7 | **Translation glossaries.** Shared term lists (approved translation per language, and "don't translate") that authors pick when translating. | Settings → Glossaries ("Add glossary", a CSV template) | The only glossary is the learner-facing one (`course.glossary`). Neither XLIFF export nor `get_translation_units` carries a term list. In Carmia's MCP model this would be org term lists that `get_translation_units` returns and XLIFF embeds. | S–M |
| 8 | **Translation validation with suggested edits.** Validators review the translation in context, and their suggested edits are imported with a click. | Translate view: "Invite validators to review in-context translations in Review 360 and import suggested edits with a click" | Review links work on a translated course, but comments are text only, with no suggested-edit type (`docs/help/preview-and-review.md`). A fix would also have to survive re-import, since translations are rebuilt from the original plus translated text. | M |

## Not counted

- **Reset-progress default (Dec 18).** Checked 2026-12-21 against Articulate's docs: the version history says "Change the default for resetting learner progress when publishing your content to LMS", and the Export to LMS article (https://www.articulatesupport.com/article/Rise-360-Export-to-LMS-PDF-and-the-Web#lms-reset) says that when you toggle **Reset learner progress** in the LMS publish dialog "you'll have the option to use it as the default state for future exports". It is set from the publish dialog, not in Settings or Format presets (whose Dec 9 entry covers appearance and navigation only), and the docs don't say whether "future exports" means this course, this author or the team. So it isn't a format-preset field. Carmia keeps the choice with the course (`tracking.resetOnUpdate`, shown in the LMS export dialog) and per live package, so a course's next export starts from its last choice, which matches the per-course reading. Revisit only if Rise's default turns out to be team-wide.
- **Rise import: lesson progress style.** Rise's Progress indicator style (Theme default, Circular fill, Incomplete/Complete) corresponds to Carmia's `navigation.progressStyle`. `packages/import/src/rise.ts:887` reads `progressIndicatorStyle` only as the *step* indicator (dots, numbers or none), and nothing maps to `progressStyle`. Whether a Rise export stores lesson progress style under that key or another one is **unverified**, because no Rise export fixture has the field. Check it against a real export; it could be a small silent loss on import.
- **Floating previous/next buttons.** Rise's Full width maps to Carmia's `bar`, and Floating maps to `card` (`rise.ts` `lessonButtons`). Both styles exist, so this isn't a gap. Whether `card` looks like Rise's Floating is **unverified**.
- **Scenario character selection (Dec 9) and AI lesson generation into an existing course (Nov 12):** part of AI generation, which Carmia does through MCP.
- **Credit estimates, AI Voice deprecation notice, "Ask Articulate MCP" and ChatGPT/Claude/Copilot MCP:** Articulate account or AI plumbing. Carmia has its own MCP server.
- **Google Drive and OneDrive integrations** ("Turn files into courses") and connected-source alerts: optional, and they need OAuth apps.
- **Thinkific:** optional. If item 1 is built, a multi-language Thinkific publish would come along with it.
- **Reach 360:** Articulate's LMS. Carmia offers LTI 1.3, live packages and share links instead.
- **Quick reference, Guide and Interactive video presets:** "Coming soon" in Rise. Guide was canceled.
- **AI Tutor and AICC:** dropped by the user.
- **Guide image annotations (blur, magnify):** Guide was canceled.

## Suggested order

1. **Small fixes in one pass: 5 and 6.**
   - Raise the share-link password minimum to 8 in the UI, the server and MCP. Keep existing hashes working.
   - Add a learner "don't record my answers" choice and a notice, for share links and `/join`.
   - While in there, check the Rise import's progress-style mapping against a real export (see Not counted).
2. **Block clipboard (3).** Ctrl/Cmd+C, X and V for one block or a Manage-blocks selection. It should work across lessons and courses, including decks, through a studio-side clipboard: assets are referenced by org, so they paste as-is.
3. **Canvas focus order (2).** An optional `focusOrder` on canvas content. The Layers panel gets a "Reading order" tab, defaulting to `readingOrder()`. The player and print follow it, and MCP `update_canvas` accepts it.
4. **Deck slide editor (4).** A slide view for `format: "deck"` that edits one slide (its joined blocks) at a time, with a notes panel always open and resizable.
5. **Multi-language publishing (1).** This is the largest piece, and its parts build on each other:
   - A course with translations can export one LMS or web package, or one share link, holding every language.
   - The player shows a language picker on first launch and saves the choice in its state.
   - A language switch in the menu, if wanted.
   - Then glossaries (7) and suggested-edit validation (8), which share the translation pipeline.
