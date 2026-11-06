# Rise design settings audit (2026-11-06)

Status: every setting in this audit is done (course theme, block style/format, block audio) as of 2026-11-06.

Every design setting in Rise 360 (Theme panel, block Style, block Format, block Edit), checked in the
Rise UI and against real exports, and what CourseForge has. "Export key" is the field in Rise's
`runtime-data.js`, which the importer reads.

## Course theme

| Rise | Options | Export key | CourseForge |
|---|---|---|---|
| Theme | Rise, Apex, Horizon; or a Brand | `theme.themeId` | Presets (meridian, atelier, nocturne, grove) and brand kits ✓ |
| Cover layout | Split left image, Split right image, Centered, Centered overlay, Left, Left overlay, Two-thirds left image, Two-thirds right image | `theme.coverPageType` | split, two-thirds, full-bleed, minimal, card, with image side and text alignment ✓ |
| Cover image overlay | Dark or Light, 0–100% | `theme.coverImageAlpha` | Auto, or Dark/Light with strength ✓ |
| Cover logo | Upload | | ✓ |
| Start/Resume button | On/off | | ✓ (the cover's lesson list is clickable) |
| Author on cover | On/off | `theme.showAuthor` | ✓ |
| Navigation type | Sidebar, Compact, Overlay; navigation on/off | `theme.navigationType`, `theme.navigation` | sidebar, compact, topbar, overlay (full screen), none ✓ |
| Restrict navigation | On/off | `theme.navigationRestricted` | ✓ |
| Search | Learners search course content | `theme.allowSearch` | ✓ (lazy-loaded; respects restricted navigation) |
| Mark lessons complete | Learners mark lessons complete | `theme.markLessonsComplete` | ✓ (replaces automatic completion, like Rise) |
| Progress indicator style | Theme default, … | | Ring ✓ |
| Video playback speed | Learners control speed | `theme.enableVideoPlaybackSpeed` | ✓ |
| Previous/next lesson buttons | On/off; full width; Gray, Dark, Theme tint, Theme | `theme.showNavigationButtons`, `buttonNavigationStyle`, `buttonScheme` | On/off; card or full width; five colours ✓ |
| Lesson headers | Hide; Light, Gray, Theme tint, Theme, Dark, Black, Custom, Image (overlay Dark/Light + %) | `theme.lessonHeaderStyle`, `lessonHeaderColor`, `lessonHeaderImage*` | Course default with every Rise style (custom colour, black, image + wash), hide ✓; lessons can still override |
| Header height | Small, Medium, Large | `theme.lessonHeaderSize` | S, M, L ✓ |
| Lesson count labels | On/off | `theme.showLessonCount` | ✓ |
| Author avatar on lessons | On/off | | ✓ |
| Theme colour | 6 presets or custom; contrast Auto/Light/Dark | `theme.colorAccent`, `accentContrast` | Brand colour ✓, contrast solved ✓ |
| Fonts | Pairings; heading, body, UI separately; custom uploads | `headingTypefaceId`, `bodyTypefaceId`, `uiTypefaceId` | Heading, body, interface font, uploads ✓; Rise font files import |
| Block entrance animations | On/off | `theme.animateBlockEntrance` | ✓ (course.animateBlocks) |

## Blocks

| Rise | Options | Export key | CourseForge |
|---|---|---|---|
| Style: colour | Light, Gray, Theme, Theme tint, Dark, Black, Custom, Image | `settings.backgroundColor`, `opacity`, `opacityColor` | ✓ (custom colours and images added 2026-11-06) |
| Format: content width | S, M, L | `settings.width` | narrow, text, wide, full ✓ |
| Format: padding | S, M, L, or custom 0–200 px top/bottom (linked or not) | `settings.paddingTop/Bottom` (10 px units), `paddingLinked` | 0–XL steps, or exact px 0–200 per side ✓ (Rise's default stays the fluid theme step; other values import exactly) |
| Format: heading padding | 3 steps | | S, M, L ✓ (`style.headingSpacing`; imports Rise `textPadding`) |
| Audio narration on any block | Record, upload, or AI voice; top or bottom | `settings.audioPosition`, item audio | ✓ block narration (upload, record, AI voice via any OpenAI-compatible TTS), top/bottom, transcript; per-item on accordion, tabs, process/timeline, labeled graphic |
| Copy link to block | Deep link | | ✓ toolbar button; `#/lesson/<id>/<blockId>` links scroll to and focus the block |
| Image: zoom on click | On/off | `settings.zoomOnClick` | ✓ `content.zoom` (default on, like Rise), opens the lightbox |
| Chart: line curve | Linear, … | `settings.lineCurve` | ✓ `content.curve` linear/smooth (monotone, no overshoot); imports `natural` |
| Code block: height, auto-resize | | `settings.height`, `autoResize` | Auto height ✓ |
| Labeled graphic: media width | | `settings.mediaWidth` | ✓ imports `mediaWidth` (and text/table width) to `style.width` |
