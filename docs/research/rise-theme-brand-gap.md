# Rise Theme menu and Brands vs Carmia (2026-12-19)

Surveyed in Rise 360 (course Theme mode, Articulate account Brands) to plan the brand-kit upgrade.

## What Rise has

**Theme mode** is a full-screen workspace: a section list on the left, a live learner preview on the right, and a device switcher (desktop, tablet portrait and landscape, phone portrait and landscape). Sections:

| Section | Controls |
|---|---|
| Style | Brand picker (logo, fonts and swatches shown per brand; "Manage brands"), theme gallery with thumbnails (Rise, Apex, …) |
| Cover Page | Course image; 10 layouts as thumbnails (Left, Centered, Centered overlay, Left overlay, Split left/right image, Two-thirds left/right image, …); logo upload; Start/Resume button |
| Navigation | Type: Sidebar, Compact, Overlay (thumbnails); Navigation on/off; Restrict; Search; Learners mark complete; Progress style (Theme default, Circular fill, Incomplete/Complete, None); Video playback speed. Buttons tab: Previous/Next lesson buttons |
| Lesson Headers | Hide; 7 styles as thumbnails (Gray, Light, Theme tint, Accent, Black, Custom color, Image + image editor); Height S/M/L; Lesson count labels; Author avatar |
| Colors | Theme color: 6 named presets (Sky, Blueberry, Jelly, Cherry, Tangerine, Basil) + Custom; Contrast: Auto, Dark, Light |
| Fonts | Recommended pairings (heading + body, previewed); More: heading and body pickers (17 built-in + custom); "Manage my custom fonts" |
| Blocks | Entrance animations |

**Custom fonts:** a family name and three WOFF slots only (Regular, Bold, Italic). OTF/TTF must be converted elsewhere first.

**Brands** (account level): primary color, additional colors (offered in every color picker), logo, heading and body font (from organization fonts), *Apply by default* to new content, and a permission for who can create, edit and delete brands.

## Where Carmia stands

Course settings already match or exceed Rise: 5 cover layouts × image side × alignment × overlay; 5 navigation types (adds top bar and none); progress ring/check/none; lesson buttons with style and color; 8 lesson-header surfaces with S/M/L/full; text size; interface font; block defaults. Brand kits already exceed Rise brands: secondary, accent and neutral colors, a palette, 3 logo variants, shape, mode, motion, guidance (voice, do, don't, imagery), locks, imports from a website or design tokens.

## Gaps to close

1. **Theme workspace.** Theme settings live in a 330 px side panel; the learner view is a separate Preview. Build a full-screen Theme mode like Rise's: sections on the left, the live player (cover, menu, a lesson) on the right, device switcher.
2. **Visual choices.** Cover layouts, menu types and header styles are text toggles; show them as thumbnails.
3. **Theme gallery and brand picker.** The theme is a plain dropdown in the editor bar. Show starter themes and brand kits as cards (logo, fonts, swatches), with "update available" for a newer kit version.
4. **Colors section.** No course-level color choice without a kit: add theme-color presets plus custom, and a contrast choice (Auto, Dark, Light) that the contrast solver honors.
5. **Fonts section.** No pairing gallery and no heading/body pickers per course (the interface font is a free-text field). Add recommended pairings, heading/body/interface pickers over bundled fonts plus the organization's fonts.
6. **Organization font library with family bundles.** Upload a whole family at once (zip, or many TTF/OTF/WOFF/WOFF2 files); read weight, style and family from each file (OS/2 and name tables); convert to WOFF2; support every weight 100–900, italics and variable fonts; preview each face; license confirmation; usable in any kit or course.
7. **Brand kit extras.** Apply by default to new courses; who can manage kits (everyone or admins); kit palette colors offered in every color picker.
