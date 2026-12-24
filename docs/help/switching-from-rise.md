---
title: Switching from Rise
summary: Move your Rise 360 courses (and Rise.com courses, which close on December 31, 2026) into Carmia, check them, and republish them to your LMS.
section: Getting started
order: 5
---

Carmia works the same block-by-block way as Rise, and it imports Rise courses as they are. You end up with editable courses, not a frozen copy. This guide takes a library across in four steps.

## 1. Export your courses from Rise

In Rise 360, open a course, select **Publish**, choose **Web** (or **LMS**, in SCORM 1.2, SCORM 2004, xAPI or cmi5), then **Download**. Every format gives Carmia the same result, so use whichever is quickest. Keep the zip exactly as Rise made it.

For a whole library, put the zips in one folder, or zip them together; you'll import them in one go.

### Coming from Rise.com?

Articulate is ending Rise.com on **December 31, 2026**. Articulate says it can't export courses out of Rise.com. Instead, it moves Rise.com teams to Reach 360 and transfers their courses into Rise 360 as part of that migration (start it by writing to success@rise.com). Rise 360 needs an Articulate 360 Teams subscription with an authoring seat. Once your courses are in Rise 360, export them as above and bring them into Carmia. Check Articulate's [Rise.com FAQs](https://www.articulatesupport.com/article/Rise-com-FAQs-for-Articulate-360) for the current details: these are Articulate's terms, not ours.

## 2. Import them into Carmia

On **Courses**, select **Import** and choose the zips, the folder, or the zip of zips. A status panel shows each course as it lands, with anything that came across differently. Under **Brand kit**, **Automatic** keeps each course's Rise colors and fonts; pick a kit to restyle them all at once. See [Importing documents and Rise courses](/help/importing) for the details.

What comes across: lessons, sections, quizzes with their settings, every Rise block (text, statements, notes, quotes, lists, images, galleries, audio, video, embeds, attachments, code, accordions, tabs, process, timeline, flashcards, labeled graphics, sorting, scenarios with every character pose, buttons, knowledge checks, surveys, charts, dividers and continue buttons), the theme (cover, navigation, fonts, lesson headers), background colors, spacing and narration. We test this block by block against a Rise course that uses every block and setting; see [How faithful is a Rise import?](/help/importing#how-faithful-is-a-rise-import).

## 3. Check each course

- **Alt text.** The Rise exports we've tested didn't include it, so expect to add it. Any an export does include is kept. Select **Check**, then **Add alt text**: every picture is there beside a box for its description, so you can work straight down the list. A connected AI assistant can fill it in too.
- **Storyline blocks.** A Rise export doesn't hold the Storyline project, so these aren't imported. Publish the interaction from Storyline and add it with a [Storyline block](/help/media#storyline-content).
- **The import notes.** Open the course from the status panel: it lists anything left out (usually blocks that were empty in Rise) and anything worth checking.
- **A second pair of eyes.** Send a [review link](/help/preview-and-review) to a subject-matter expert before you republish.

## 4. Republish to your LMS

Use **Export → LMS package…** in the same standard you used before (SCORM 1.2, SCORM 2004, xAPI or cmi5), and upload it to your LMS as a new package or in place of the Rise one. Learners' records from the Rise package stay in your LMS; ask your LMS how it treats attempts when a package is replaced.

Better still, use a [live package](/help/live-packages): upload it once, and every later update you publish in Carmia reaches learners at their next launch, with their progress kept. No more re-exporting and re-uploading for each fix.

## Doing it at scale

An AI assistant connected to Carmia can take the repetitive work: import a folder, apply your brand kit, add alt text, and report what each course needs. See [Connect an AI assistant](/help/ai-assistants).
