# Rise block settings audit: 2026-12-23

Every block's **Format** and **Style** panel was opened in Rise and read, 60 blocks in all, on a throwaway test course. So were the main **Content** panels. Dropdowns were opened to read their choices. Checked against Carmia at main@dc2972c.

Earlier audits opened one block's Format panel (Process) and took the rest from release notes and exports. That's why these were missed.

Not opened: the scenario editor's own settings, custom blocks, and the content panels of the code block, line chart and dividers.

## Shared by every block: parity holds
Color (Light, Gray, Theme, Theme tint, Dark, Black, Custom, Image), block padding with custom top and bottom, content width, heading padding, audio position. Rise's Contrast (Auto/Light/Dark) isn't needed: Carmia solves contrast itself.

## Missing in Carmia

| Block | Rise setting | Choices in Rise |
|---|---|---|
| Statement A, B, D | Divider; divider size; divider padding | On/off; S M L; S M L |
| Note | Note size; corner radius; icon color; own icon upload | S M L; slider; color; file |
| Quote (all) | Quote padding; image size | S M L; S M L |
| Quote A | Dividers; divider size | On/off; S M L |
| Quote C, on image | Quotation icon | On/off |
| Quote on image | Alignment; overlay; opacity | Left Center Right; Light Dark; % |
| Quote carousel | Border | On/off |
| Lists | Indent; number, checkbox or bullet color | S M L; color |
| Columns | Images in columns | On/off, one per column |
| Table | Cell padding | S M L |
| Text on image | Overlay color | Color (opacity exists) |
| Gallery | Link on each image | Web, lesson, email |
| Accordion, labeled graphic, process, scenario, charts | Heading level | H2 to H5 |
| Timeline | Heading levels | H2/H3, H3/H4, H4/H5 |
| Accordion, tabs | Image position in an item | Left, center, right, full width |
| Accordion, tabs, process, timeline, labeled graphic | Video or web embed in an item | Carmia: images only |
| Labeled graphic | Card position per marker; more marker icons | Auto Left Right; a larger set than Carmia's 12 |
| Process | Step label on/off, and its wording | Switch and text |
| Flashcards | Flip hint | On/off |
| Button, button stack | Button width; space between buttons | S M L or pixels (Carmia: full width only); S M L or pixels |
| Continue | Complete **all** blocks above | Carmia: only the block directly above |
| Continue | Button width | S M L or pixels |
| Knowledge check | Number of retries | None, 1 to 10, Unlimited (Carmia: on/off) |
| Knowledge check | Color for correct and for incorrect | Colors |
| Knowledge check | What's revealed after submitting | Reveal all, Show selected, Hide all (Carmia: quizzes only) |
| Matching | Which column stays still | Choices or matches |
| Bar and line chart | Names for the two axes | Text |
| Pie chart | Values as numbers or percentages | Carmia: percentages only |
| Code snippet | Background color | Color |
| Embed | Show metadata (a link card) | On/off |
| Sorting, flashcards, accordion, tabs, process, timeline, quote carousel, embed, attachment, knowledge check, survey | White cards on a colored background | On/off |

## Partly there
- **Corner radius** (note, images, galleries, video, buttons, labeled graphic): Rise has an exact slider; Carmia has the theme's, square, rounded (and pill for buttons).

## Importing from Rise
An export stores a setting only once someone has changed it, and the coverage course has these at their defaults. So the export's names for most of them aren't known yet, and the importer drops them without saying so. Next: change each one in the test course, export it, and read the names. Known to be dropped now: `valueType` (pie), `opacityColor` (text on image).

## Rules for building
- Defaults keep today's look, so existing courses don't change.
- Any color still goes through the contrast solver. Correct and incorrect also keep their icons, never color alone.
- Heading level changes the level, not the size.
- Each setting lands in the schema, editor panel, player, print, Rise import, AI assistant tools, help and tests.

## Scenario and custom block (checked later the same day)
Read from the data format in Rise's own exported player, which lists every setting, and from Articulate's pages. The panels themselves weren't opened.

- **Scenario, was missing:** background blur on or off, audio on a scene, text that sets the scene (not said by the character), an expression with each response's feedback, a "Try again" button. All added. Carmia goes further on variables, decision scenes, endings, chat style and four choices (Rise: three).
- **Custom block, was missing:** transcript and no-skip on audio and video. Added. Rise's data format also has media triggers (when a clip plays, pauses or ends) and slides inside a container, but its editor only offers show, hide and toggle on click. Carmia has states, variables, hover, timed and conditional triggers, which Rise's editor doesn't.
- **Knowledge check, was missing:** must answer correctly. Added; holds the lesson and those after it, as in Rise.
- **Import:** a Rise custom block isn't converted (the import says so). No export with one in it has been available to work from.
