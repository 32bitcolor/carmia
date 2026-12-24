---
title: Importing documents and Rise courses
summary: Turn Word documents, PowerPoint decks, PDFs, Markdown files or Rise 360 exports into courses, one at a time or many at once.
section: Getting started
order: 4
---

You don't have to start from a blank page. Carmia can turn a document you already have into a first draft of a course, with lessons, text, pictures and tables in place. Moving over from Rise? Import your whole library in one go.

![The Import courses dialog after importing a PowerPoint deck: 3 lessons, 7 blocks, 1 picture, with a hidden slide left out and a reminder about alt text](/help/import-dialog.png)

## Import a file

1. On the **Courses** page (or inside a folder), select **Import**.
2. Drop a file on the dialog, or select **Choose files**.
3. Choose where the course goes and, if you like, a brand kit (see below).
4. Select **Import**. The dialog shows the file uploading and converting. When it's done, it lists what was converted, anything that wasn't, and anything worth checking.
5. Select **Open the course** to start editing.

You can close the dialog while a file is importing: the import carries on, and the status panel shows how it went.

## Import many courses at once

![The Import courses dialog with five Markdown files chosen, a folder picker, the destination and the brand kit](/help/bulk-import-chosen.png "Several files chosen")

Choose as many files as you like (up to 100 at a time, each up to 600 MB), in any mix of formats:

- **Several files:** select them together in **Choose files**, or drop them on the dialog.
- **A folder:** select **Choose a folder**, or drop a folder. Carmia looks through it, including folders inside it. Word, PowerPoint, PDF, Markdown, HTML and zip files are imported; an unzipped Rise export (a folder with an index.html) becomes one course; a Markdown file brings the pictures in its folder. Anything else (spreadsheets, read-me files) is skipped, and the status panel lists what was skipped.
- **A zip of several exports:** a zip holding several Rise export zips, Word or PowerPoint files, or unzipped Rise exports is unpacked, and each becomes its own course. A zip with a single Rise export, or a Markdown file and its pictures, is one course, as before.

Then pick the options that apply to every file:

- **Put the courses in:** My courses, or any folder you can add courses to.
- **Brand kit:** **Automatic** gives documents your organization's default brand kit and lets Rise courses keep their own colors and fonts. Pick a kit to give every imported course, Rise ones too, that kit's colors, fonts and logo.
- **PowerPoint options** (when you've chosen PowerPoint files): import them as Training Decks, or include speaker notes as text.

Select **Import N files**. The dialog closes and the import status panel opens, so you can carry on working while the files import.

## The import status panel

![The import status panel over the course list: four of five files imported, each with an Open link, and the last one still saving its pictures](/help/bulk-import-panel.png "The import status panel")

The panel sits in the corner of the studio (at the bottom of the screen on a phone) and follows you from page to page, including into the editor. It shows:

- **Overall progress**, and how many files are done or failed.
- **Each file's stage:** uploading (with a percentage), waiting, reading, converting, saving pictures and media, then imported or failed. A few files import at the same time; very large exports take turns.
- **What was imported:** the course title, its format, and how many lessons, blocks and pictures it has.
- **Warnings and errors, in plain language.** Select the arrow on a file to see them, grouped as:
  - **Not imported:** content with no Carmia equivalent yet, such as a Rise block type that doesn't convert.
  - **Missing media:** pictures, videos or other files the content needed that weren't in the upload or couldn't be read.
  - **Converted with changes:** content that came across, but not exactly as it was (for example, a scenario trimmed to 60 slides, or a Rise microlearning imported as a course).
  - **Duplicate title:** you already have a course with the same name. The new one is still imported; rename one of them.
  - **Worth checking:** nothing was lost, but you'll want a look (alt text, an empty lesson).

  Nothing is left out without a mention: if the converter had to drop or approximate something, it's listed here.

For each file you can:

- **Open** the new course.
- **Retry** a file that failed. Carmia keeps the uploaded file until you dismiss the import, so a retry doesn't upload it again. If the upload itself didn't finish (for example, you closed the page), you're asked to choose the file again.
- **Cancel** a file that's still uploading or waiting its turn.

When everything is done, **Open all** lists the new courses together in the course library, and **Dismiss** clears the import from the panel (the courses stay, of course).

Select the arrow at the top to minimize the panel to a small progress bar, or press **Esc** while it has focus; select the bar to open it again. Screen readers hear when each file finishes or fails, and when the whole import is done.

The status is kept on the server, so refreshing the page or signing in on another computer doesn't lose it. If the server restarts in the middle of an import, the files it was working on are picked up again automatically.

### Limits and safety

- Up to 100 files at a time, 600 MB each and 5 GB altogether. Files over 95 MB upload in parts, and a dropped connection resumes where it left off.
- Zips are checked before they're opened: a zip that would unpack to far more than its size (a "zip bomb"), more than 1.5 GB in total, or more than 20,000 files is refused with a message.
- Imports follow the same rules as importing one file: viewers can't import, and courses only go into folders you can add courses to.

## What each format gives you

| File | How it's read |
|---|---|
| **Word** (.docx) | The Title style becomes the course title and Subtitle its description. Heading 1 starts a lesson; Heading 2 and below start sections inside it. Bold, italic, links, lists, tables and pictures (with their alt text) come along. A Caption under a picture becomes its caption. |
| **PowerPoint** (.pptx) | A title slide gives the course title and subtitle. PowerPoint sections become lessons, and each slide becomes a section with its heading, bullets, pictures and tables. Without sections, every slide is a lesson. Hidden slides and logos repeated on most slides are left out. Tick **Include speaker notes** to bring the notes in as text, or **Import as a Training Deck** to keep the slides as slides, with their notes for presenter view ([Training Decks](/help/training-decks)). |
| **PDF** | Read from the text layer. Larger text and standalone bold lines become headings; running headers, footers and page numbers are removed; paragraphs are rejoined across lines and pages; bulleted and numbered lines become lists. Pictures aren't imported, so import the original Word or PowerPoint file when you have it. Scanned PDFs need OCR first. |
| **Markdown** (.md) | `#` is the course title, `##` a lesson, `###` a section. See below for notes and questions. A .zip with the Markdown file and its pictures (such as a Notion or Obsidian export) brings the pictures too. |
| **HTML** | Read like Markdown, using `h1`–`h6`. |
| **Rise 360** | Export the course from Rise as **Web**, **SCORM 1.2**, **SCORM 2004**, **xAPI** or **cmi5** and upload the .zip, as it is. Every format gives the same result. Lessons, quizzes (with their passing score and settings) and these blocks convert, with their background colors (exactly as set in Rise) and spacing: text, headings, columns, statements (all four styles), notes, tables, quotes (with names, photos and backgrounds, including quote carousels), lists, images (centered, full width, banner, image with text beside it and text on image), galleries (carousel and grids), dividers, continue buttons (with their “complete the content above” message), buttons, accordions, tabs, process, timeline, flashcards, labeled graphics, embedded videos and web pages, code snippets, custom code blocks, charts (bar, line and pie, with their colors), sorting activities, scenarios (with their characters in every Rise pose, backgrounds and branching), surveys (every question type: linear scales, sentiment faces with their labels, multiple choice, multiple response, short and long answers, and which questions are required), and knowledge checks (multiple choice, multiple response, fill in the blank, matching). Large text Rise authors use as a heading becomes a real heading. The Theme panel comes across too: cover layout, navigation, search, lesson headers, lesson buttons, the author, the course's fonts (with their files), block audio narration with its transcripts, and each block's format settings (exact padding, content width, heading spacing, image zoom, including on tabs, accordions, process steps and labeled graphics, image-and-text image size, embed borders, and smooth line charts). See [Cover page, navigation and lesson headers](/help/design-settings). |

In every format, a heading level used only once at the very top becomes the course title, and the next level down splits the lessons. A single paragraph before the first lesson becomes the course description; more than that becomes an Introduction lesson.

## Markdown extras

Markdown can describe more than plain text:

```markdown
> [!TIP]
> Keep feedback specific.

Which feedback is specific?

- [x] The report was two days late
- [ ] You're always careless
```

- `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]` become note blocks.
- A question ending in **?** followed by a task list becomes a knowledge check. Ticked items are the right answers; with more than one ticked, learners pick all that apply.
- Code blocks keep their language, and `> quote` followed by `> — Name` becomes a quote with its attribution.

## After importing

An import gives you raw material, not a finished course. Typically you'll want to:

- **Break up long text.** Rebuild steps as a process block, options as tabs or an accordion, and key points as statements or flashcards.
- **Add alt text** to pictures. Select **Check**, then **Add alt text**, to describe them all in one list. Alt text written in Rise comes across when the export includes it.
- **Add practice and a quiz** to check understanding.

## What isn't imported

The dialog (or the status panel, for several files) lists everything that was left out. Most often:

- Charts, SmartArt, equations and embedded objects in Office files (recreate them with a chart, process or image block).
- Videos and embeds (add a video or embed block).
- Pictures in the middle of a paragraph (put them on their own line before importing).
- Old .doc and .ppt files: save them as .docx or .pptx first.
- From Rise: Storyline blocks. The dialog lists anything it left out. Rise sections come through as section headings in the lesson menu.

### How faithful is a Rise import?

We check it block by block against a Rise course that uses every block, layout and quiz question type. In the latest run (December 2026), all 65 blocks and quiz questions came across with nothing lost: every paragraph, list item, table cell, label, caption and line of custom code (179 pieces of text) and every picture, video, audio file, attachment and character pose (46 files). Layouts and settings were compared side by side with Rise's own player. Developers can run the same check on any Rise export: `node packages/import/scripts/rise-fidelity.ts <export.zip>` lists each Rise block, what it became and anything lost.

## With an AI assistant

Ask your assistant to "import this document as a course". It uses `import_course`, which accepts the same formats as text, a file or a public link, and then improves the draft with the usual tools.
