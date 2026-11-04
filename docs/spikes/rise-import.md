# Spike: importing Rise 360 courses (Phase 0)

**Verdict: feasible, and partially built.** (Since Phase 5 step 6 this lives in `@courseforge/import`, with zip upload and asset copying in the studio and MCP `import_course`.) `@courseforge/rise-import` converts a real Rise export to a valid CourseForge document today.

## How Rise stores a course

Every Rise web, SCORM and xAPI export embeds the full course as **base64-encoded JSON** in its runtime page. Rise has used three forms across versions:

| Form | Where |
|---|---|
| `deserialize("<base64>")` inside `__fetchCourse` | current exports, `scormcontent/index.html` (SCORM) or `index.html` (xAPI/web) |
| `window.courseData = "<base64>"` | older exports |
| `__resolveJsonp("course:<locale>", "<base64>")` | localised exports, `locales/<locale>.js` |

Some exports may LZW-compress the payload (`lib/lzwcompress.js` ships with every export). The sample we tested was plain base64. Compressed payloads are detected and reported but not decoded yet.

## Data model (observed in a real export)

- Top level: `{ course, labelSet, fonts, media }`.
- `course.theme`: `themeId`, `colorAccent`, `coverPageType` (e.g. `SPLIT_LEFT_IMAGE`), `navigationType` (`SIDEBAR`), `navigationRestricted`, `buttonNavigationStyle`, `blockCorners`, `blockPaddingTop/Bottom` (30), `animateBlockEntrance`, `lessonHeaderSize/Style`, typeface ids, and others.
- `course.lessons[]`: `{ id, title, type: "blocks" | "quiz" | "section", items: Block[] }`.
- Block: `{ id, type, family, variant, items[], settings }`.
  - `type` / `family` / `variant` examples: `text/text/"heading paragraph"`, `divider/continue/continue`, `knowledgeCheck/…/"multiple choice"`, `image/image/hero`, `interactive/interactive/tabs`, `list/list/numbered`, `multimedia/multimedia/embed`.
  - `settings`: `backgroundType` (LIGHT, GRAY, THEME, THEME_TINT, DARK, BLACK), `paddingTop/Bottom` in 10px units, `paddingLinked`, `cardMode`, `entranceAnimation`, `opacity`/`opacityColor`, `zoomOnClick`, `accentColor`, `columnBehavior`, `*Contrast`.
  - Rich text is HTML wrapped in `<div data-editor-id>`, sometimes with inline `font-size` spans.
  - Knowledge check items: `{ type: MULTIPLE_CHOICE | MULTIPLE_RESPONSE | MATCHING | FILL_IN_THE_BLANK, title, answers[{ title, correct, matchTitle? }], feedbackType, feedback*, … }`.
  - Media: `{ image: { key, crushedKey, useCrushedKey, dimensions, originalUrl } }`. Files sit under `assets/` in the package.
- `labelSet.labels`: the full UI and screen-reader label vocabulary (e.g. `a11yBlockChartBar`). It's a useful checklist for our own label set.

## Result on a real export

The test package was a public 5-lesson SCORM 1.2 course (Dutch) from a GitHub repo. It was used locally only; none of its content is committed.

- 5 of 5 lessons converted. **164 of 186 blocks converted (88%)** into a schema-valid document.
- Skipped: 20 `multimedia/embed` (YouTube) and 2 `knowledgeCheck/matching`. These need embed and matching blocks (Phase 4).
- It renders in the CourseForge player with the course's brand colour (`#ff631e`), automatically darkened where needed to meet contrast.

## What's mapped now

| Rise | CourseForge |
|---|---|
| text (paragraph, heading, heading paragraph, columns) | `text` |
| statement A/B/C/D, note | `statement` bold/rule/band/marker, `note` |
| quote A–D, on image, carousel (first quote only) | `quote` |
| list numbered / checkbox / bulleted | `list` |
| image hero / centered / full / text aside / text overlay | `image` |
| divider, numbered divider, spacer, continue | `divider`, `continue` |
| accordion, tabs, process, timeline, flashcard grid/stack | same |
| knowledge check MC / MR | `knowledge-check` |
| backgroundType, padding, entrance toggle | `style.surface`, `paddingTop/Bottom`, `entrance` |
| theme colorAccent, coverPageType, navigationRestricted | `theme.brand.primary`, `cover.layout`, `navigation.restricted` |

## Not done yet

- LZW-compressed payloads.
- Quiz lessons, sections (sidebar groups), and these blocks: gallery, multimedia (video/audio/embed/attachment/code), labeled graphic, sorting, scenario, matching, fill-in-the-blank, charts, Storyline, code blocks.
- Copying media files out of the package into CourseForge's asset storage. Today paths are rewritten to a configurable `assetBase`.
- A zip-upload UI (studio, Phase 4).

## Legal note

The importer reads content that users exported themselves (interoperability). It uses no Articulate code or assets. Use "Rise-compatible import" in docs, never "Rise" in product naming.
