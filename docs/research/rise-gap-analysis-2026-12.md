# Rise 360 ↔ CourseForge gap analysis (2026-12-06)

Inputs: the live Rise survey and release notes in `rise-catalog-2026-12.md`, the earlier design-settings audit
(`rise-design-settings-audit.md`, every item ✓ since 2026-11-06), and CourseForge `main@8ad8091`.

Legend: ✅ CourseForge has it (often more) · 🔨 gap, built in this pass · 📝 gap, specced instead (needs an
owner decision, an outside account, or paid AI credits) · ➖ deliberately different.

## Status after the pass (2026-12-06)

Every 🔨 row below is **built, tested and committed**: B1–B9, C1–C5, W1–W6, P1, L1–L3. The commits are 800fc26 (block options, P1, L1, L3, W4, B8),
20c19b6 (B1 survey), b5af95b (W2, W5, W6), a1b2c95 (W1 snapshots), 519bca3 (L2), a4fb632 (C1–C4), ae46a2f (C5),
ec128d8 (W3) and 6bffa74 (the *Link to lesson* toolbar button for W4, plus help docs). The 📝 rows are specified in
`rise-parity-specs-2026-12.md`. The Rise importer for survey blocks is waiting for a real export to use as a fixture (see the specs).


## Where CourseForge already matches or beats Rise

- **Blocks.** Every Rise block family exists (text, statement, note, quote, list, image, gallery, multimedia,
  interactive, knowledge checks, chart, divider/continue/spacer, code, Storyline, scenario, math). CourseForge
  also has stats, cards, hero, before/after, scrollytelling, interactive video, and table sorting.
- **Quizzes.** Rise has 4 question types plus banks. CourseForge has 9 (adds ordering, hotspot, numeric, likert,
  reflection), confidence rating, retry-missed-only, answer-reveal modes, timer display modes, skip-ahead,
  and a question library.
- **Scenario.** CourseForge has a graph scenario with variables, routes and an emotion cast. Rise's classic
  scenario is linear choices.
- **Canvas interactivity.** CourseForge has hover/selected/visited states, variables, conditions, and
  time/enter-view triggers. Rise's custom blocks only show, hide and toggle on click.
- **Theme, navigation, headers, block style/format, block audio, labels, XLIFF, RTL.** All match (see the
  audit).
- **Publishing.** SCORM 1.2/2004, xAPI, cmi5, live packages (= Rise Connected Packages), web export, PDF,
  review links, and comments.
- **Library.** Folders, sharing, shortcuts, the Deleted tab, translated copies, and question/library banks.

## Gaps

### Blocks and block content
| # | Rise | CourseForge before | Plan |
|---|---|---|---|
| B1 | **Survey block**: title, questions (linear scale 2–10 with end labels, sentiment, multiple choice, multiple response, short response ≤300, long response ≤5000), required flag, anonymous responses, results viewed in Rise, labels editable | none | 🔨 new `survey` block, response API, results in the editor, labels, Rise import |
| B2 | **Timeline**: a separate block where each event has a date, title, description, media and audio | process `timeline` variant with no date; Rise import drops the date | 🔨 optional `date` on process items, shown by the timeline variant; import keeps it |
| B3 | **Flashcards**: each side is Text, Centered image or Full-card image; audio per side; manual card size | front text + image, back text only | 🔨 per-side `display` (text/image/full), back image, per-side narration; import keeps back media |
| B4 | **Labeled graphic markers**: icon style (plus, dot, info, question, check, ×, heart, pin, arrows, letters, numbers), marker colour, media per marker, heading level | title, body, narration | 🔨 marker `icon`, block marker colour, marker `media`; import keeps marker media |
| B5 | **Text**: "Subheading" and "Paragraph with subheading" variants | heading + paragraph only | 🔨 `subheading` and `subheading-paragraph` variants (H3); import maps them |
| B6 | **Divider / numbered divider colour**; Continue corner radius, colour, width; Button alignment, corner radius, width | fixed | 🔨 shared `accent` colour + `shape` + `fullWidth` on these blocks |
| B7 | **Media corners**: rounded corners on image, gallery, video, Storyline, labeled graphic | theme shape only | 🔨 block-level `corners` override (theme / square / rounded) |
| B8 | **Audio / video "disable forward seeking"** and video resume-where-paused | none | 🔨 `preventSkip` on audio, video and interactive video; uploaded videos remember their position in the learner's progress |
| B9 | **Note**: custom icon (upload), separate note colour, corner radius | 4 tone variants | 🔨 `icon` (built-in set) + custom colour (contrast-solved) |
| B10 | **Scenario start card** customisation, and the full-screen "character photo + chat" style | scenario block | 📝 spec (next pass: a chat-style variant) |

### Custom blocks (Rise's responsive canvas)
| # | Rise | CourseForge before | Plan |
|---|---|---|---|
| C1 | Shapes: square, rectangle, circle, chevron, octagon, star, burst, cloud, triangle, bookmark, plus, parallelogram, speech bubble, shield, arrow | box, pill, circle | 🔨 shape kinds as SVG |
| C2 | Lines and arrows (solid, dashed, single and double heads, dot/bar/diamond ends) | none | 🔨 `line` element |
| C3 | Gradient fills | none | 🔨 two-stop gradient on shapes |
| C4 | Audio and video objects in the canvas | none | 🔨 `audio` and `video` elements |
| C5 | Template gallery: about 60 prebuilt layouts (Comparisons, Prompts, Core Concepts, Testimonials, Diagrams…) | block templates (user-saved) | 🔨 a starter gallery of canvas templates in the picker |
| C6 | Responsive containers (rows/columns) with per-device (tablet/phone) tweaks | % frames + "stack" or "scale" on phones | 📝 spec: per-breakpoint frame overrides (a large editor change) |

### Authoring workflow
| # | Rise | CourseForge before | Plan |
|---|---|---|---|
| W1 | **Snapshots**: save a named version, restore | none (Yjs history only) | 🔨 named + automatic snapshots, list, preview, restore |
| W2 | **Find and replace** | MCP tool only | 🔨 editor dialog (Ctrl+H), course-wide, match case, reusing the MCP logic |
| W3 | **Manage blocks**: multi-select, select all, bulk duplicate/delete/move, apply one style to many, copy to another lesson or course | one block at a time | 🔨 Manage-blocks mode in the lesson canvas |
| W4 | **Lesson links** in text and images | buttons only | 🔨 `#lesson:<id>` links in rich text + image `link` |
| W5 | **Bulk paste** answer choices / sorting items (one per line) | one at a time | 🔨 "Paste list" in list-type form fields |
| W6 | Eyedropper + unified colour picker | native colour input | 🔨 EyeDropper API button where supported |
| W7 | Lesson templates (From template), Course summary (AI), Generate lesson / quiz (AI), Magic import | importers (Word/PPT/PDF/Rise), block templates | ➖ AI is MCP-first by design; ✅ "Add lesson from template" built 2026-12-06 (3 built-in lesson templates, any saved template, MCP `add_lesson` `template_id`) |

### Player and learner UX
| # | Rise | CourseForge before | Plan |
|---|---|---|---|
| P1 | Progress indicator style: theme default · circular fill · incomplete/complete · none | ring | 🔨 `navigation.progressStyle` |
| P2 | **AI Tutor** (course-aware chat, button text, avatar, analytics) | none | 📝 spec: needs an LLM provider key and a data-handling decision |

### Publishing and tracking
| # | Rise | CourseForge before | Plan |
|---|---|---|---|
| L1 | Hide the cover page in LMS packages | cover follows the course | 🔨 `tracking.hideCover` |
| L2 | Connected package: **notify learners** of updates (banner), **reset progress after updates** | live packages | 🔨 both options per live package |
| L3 | Only load in LMS (refuse to run outside an LMS) | none | 🔨 `tracking.lmsOnly` |
| L4 | Track completion by a Storyline block | lessons, quiz or Storyline block | ✅ built 2026-12-06 (in-frame SCORM bridge + postMessage; `tracking.completeBy: "storyline"`) |
| L5 | Quick Share: guestbook, view tracking, per-learner completion, expected audience, Analytics dashboard with AI insights | public links, live-package stats | 📝 spec ("Share link + Analytics", a sizeable feature) |
| L6 | Reach 360, Thinkific, AICC | none | 📝 / ➖ (third-party accounts) |

### AI (Rise 360 AI)
AI course drafts, AI blocks, image, audio and avatar generation, AI translation, Nova and the AI Tutor run on
Articulate's credit-metered models. CourseForge is MCP-first: Claude or ChatGPT drive every tool. TTS
narration through any OpenAI-compatible endpoint already exists. 📝 The AI Tutor is the one learner-facing
gap worth specifying (P2).
