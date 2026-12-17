# Rise parity audit: 2026-12-17

A fresh walk through Rise 360 in Chrome, done in a throwaway course ("ZZ-CF-research", deleted afterwards), plus Articulate settings and the Rise version history (last updated 2026-12-15). Each item was checked against the CourseForge code at main@c0fbc8a.

Earlier audits: `rise-catalog-2026-12.md` (2026-12-06), `rise-parity-review-2026-12-09.md`.

## Unchanged since the 2026-12-06 catalog (parity holds)

- **Block library:** every category and variant matches the catalog.
  - Text, Statement A–D + Note, Quote A–D + on image + carousel, three lists.
  - Image centred, full width and with text.
  - Gallery: carousel and 2/3/4-column grids.
  - Audio, Video, Embed.
  - Accordion, Tabs, Labeled graphic, Process, Sorting, Timeline, Flashcard grid and stack, Button, Button stack, Storyline, Scenario (classic).
  - Knowledge check: MC, MR, Fill in the blank, Matching, Draw from bank.
  - Survey; Bar, line and pie charts; Continue, Divider, Numbered divider, Spacer.
  - Block templates; Code (add code and upload project); Custom block.
- **Add content:** lesson (blank, generate, magic import, template), quiz (blank, generate, magic import), course summary, section.
- **Quiz settings:** all match.
  - Retries none/1–10/unlimited; include in lesson count; continue button style; timer.
  - Passing score; require pass to continue; skip ahead if passed.
  - Randomise questions; shuffle answers; reveal answers (all, selected, hidden); correct and incorrect colours.
  - Question types MC, MR, Fill in the blank, Matching and Draw from bank, with feedback by any response, correct/incorrect or per choice, plus question image and audio.
  - Question menu: duplicate, delete, add to bank.
- **Theme panel:** cover page, navigation, lesson headers, colours, fonts and Blocks (entrance animations on/off).
  - Settings that map onto `course.cover`, `navigation`, `lessonHeader`, `animateBlocks` and the theme: search, mark complete, progress style, video speed, header style/image/height, lesson count, author avatar.
- **Course settings tabs:** Source content, AI Tutor (dropped by decision), Translations, Labels, Collaborators.
- **LMS publish:**
  - Formats: SCORM 1.2/2004 2nd–4th, xAPI, cmi5; AICC was dropped by decision.
  - Connected package with notify learners and reset progress.
  - Tracking by percentage, quiz or Storyline block.
  - Passed/Complete reporting, exit link, hide cover page, "Only load in LMS" (`tracking.lmsOnly`).
- **Publish targets:** Quick Share, LMS, Web, PDF. CourseForge also has LTI 1.3.
- **Create new content types:** Course, Microlearning, Guide (cancelled by decision), Interactive video, Scenario, Training deck.
- **Analytics:** Quick Share metrics plus "Presented in live sessions" both match `/analytics`.

## Gaps

| # | Rise feature | Where in Rise | CourseForge today | Size |
|---|---|---|---|---|
| 1 | **Format presets:** org-wide starting settings per content type (Course, Microlearning, Guide, Interactive video, Scenario, Quick reference, Training deck). Tabs: Theme, Cover page (8 layouts, logo size, start button), Navigation, Lesson headers, Blocks. "Reset to defaults"; Permissions → "Manage format presets: Everyone / …". New content only. | Settings → Format presets (Beta) | Brand kits cover colour/font/logo; there are no org defaults for layout or behaviour. Every new course starts from schema defaults. | M |
| 2 | **Block defaults:** per block type, default content width, padding, background, font size, colour and letter spacing. New blocks use them; optionally apply to existing blocks. | Labs → Theme → Block defaults | Block style is set per block only. | M |
| 3 | **Cover logo size** S/M/L | Theme → Cover page | `cover.logo` has no size. | S |
| 4 | **Reset progress after updates on a *standard* package:** a re-uploaded new version clears saved progress. | Publish → LMS → Standard package | Only live packages (`LivePackage.resetOnUpdate`); standard exports have no version stamp. | S |
| 5 | **Quick Share password** | Quick Share settings | Review links have `passwordHash`; share links (`LivePackage` standard=web) don't. | S |
| 6 | **Per-question knowledge-check metrics** in Quick Share analytics (% correct per question, most-missed answers) plus "recommendations". | Analytics (2026-12-10 release) | Only survey answers are stored (`SurveyResponse`); KC and quiz answers aren't reported to the server. Recommendations are AI and map to MCP: expose the data through a tool. | M |
| 7 | **Training deck live checkpoints:** a question shown while presenting live; the audience answers on their phones and the presenter sees the results. | Training deck (2026-12-09 release) | Presenting and live-session counts exist; no audience responses. | M–L |
| 8 | **Image upload: optimised or original** | Image upload (2026-12-03 release) | Always converted to WebP (`processImage`). | S |
| 9 | **Drag-and-drop media:** drop image, video or audio files between blocks to create blocks. | Labs | Dropping an image onto an existing image block only. | S–M |
| 10 | **Publish to Thinkific:** a direct integration that keeps the course in sync. | Publish → Share | None. LTI 1.3 covers LMSs that support it. Thinkific doesn't take LTI tools, so this would need their API. | M (optional) |
| 11 | **Connected source alerts:** Google Drive / OneDrive source files flag when they change. | Labs | Source content is upload-only. | M (optional; needs OAuth apps) |

Not counted as gaps:
- AI-only features (Adapt for another audience, scenario character selection in AI generation, Generate lesson/quiz): CourseForge's model is MCP, so assistants do these through tools.
- AI Tutor and AICC: dropped by the user.
- Quick reference: listed in Format presets but not offered in Create new yet.
- Custom attachment file name: `filename` already exists.

## Suggested order

1. Small ones in one pass: 3, 4, 5, 8.
2. Format presets (1) together with Block defaults (2): the same "org starting point" feature.
3. KC analytics (6), then deck checkpoints (7), which reuse its answer reporting.
4. Drag-and-drop media (9).
5. Optional: Thinkific (10) and cloud-source alerts (11), only if wanted.
