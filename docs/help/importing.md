---
title: Importing documents and Rise courses
summary: Turn a Word document, PowerPoint deck, PDF, Markdown file or Rise 360 export into a course.
section: Getting started
order: 4
---

You don't have to start from a blank page. CourseForge can turn a document you already have into a first draft of a course, with lessons, text, pictures and tables in place.

![The Import a course dialog after importing a PowerPoint deck: 3 lessons, 7 blocks, 1 picture, with a hidden slide left out and a reminder about alt text](/help/import-dialog.png)

## Import a file

1. On the **Courses** page, select **Import**.
2. Drop a file on the dialog, or click to choose one (up to 100 MB).
3. Select **Import**. When it's done, the dialog lists what was converted, anything that wasn't, and anything worth checking.
4. Select **Open the course** to start editing.

The new course uses your organisation's default brand kit. Rise courses keep their own accent colour.

## What each format gives you

| File | How it's read |
|---|---|
| **Word** (.docx) | The Title style becomes the course title and Subtitle its description. Heading 1 starts a lesson; Heading 2 and below start sections inside it. Bold, italic, links, lists, tables and pictures (with their alt text) come along. A Caption under a picture becomes its caption. |
| **PowerPoint** (.pptx) | A title slide gives the course title and subtitle. PowerPoint sections become lessons, and each slide becomes a section with its heading, bullets, pictures and tables. Without sections, every slide is a lesson. Hidden slides and logos repeated on most slides are left out. Tick **Include speaker notes** to bring the notes in as text, or **Import as a Training Deck** to keep the slides as slides, with their notes for presenter view ([Training Decks](/help/training-decks)). |
| **PDF** | Read from the text layer. Larger text and standalone bold lines become headings; running headers, footers and page numbers are removed; paragraphs are rejoined across lines and pages; bulleted and numbered lines become lists. Pictures aren't imported, so import the original Word or PowerPoint file when you have it. Scanned PDFs need OCR first. |
| **Markdown** (.md) | `#` is the course title, `##` a lesson, `###` a section. See below for notes and questions. A .zip with the Markdown file and its pictures (such as a Notion or Obsidian export) brings the pictures too. |
| **HTML** | Read like Markdown, using `h1`–`h6`. |
| **Rise 360** | Export the course from Rise as **Web**, **SCORM 1.2**, **SCORM 2004**, **xAPI** or **cmi5** and upload the .zip, as it is. Every format gives the same result. Lessons, quizzes (with their passing score and settings) and these blocks convert, with their background colours (exactly as set in Rise) and spacing: text, headings, columns, statements (all four styles), notes, tables, quotes (with names, photos and backgrounds, including quote carousels), lists, images (centered, full width, banner, image with text beside it and text on image), galleries (carousel and grids), dividers, continue buttons, buttons, accordions, tabs, process, timeline, flashcards, labeled graphics, embedded videos and web pages, code snippets, custom code blocks, charts (bar, line and pie, with their colours), sorting activities, scenarios (with their characters, backgrounds and branching), surveys (every question type: linear scales, sentiment faces with their labels, multiple choice, multiple response, short and long answers, and which questions are required), and knowledge checks (multiple choice, multiple response, fill in the blank, matching). Large text Rise authors use as a heading becomes a real heading. The Theme panel comes across too: cover layout, navigation, search, lesson headers, lesson buttons, the author, the course's fonts (with their files), block audio narration with its transcripts, and each block's format settings (exact padding, content width, heading spacing, image zoom, including on tabs, accordions, process steps and labeled graphics, image-and-text image size, embed borders, and smooth line charts). See [Cover page, navigation and lesson headers](/help/design-settings). |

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
- **Add alt text** to pictures. The **Check** panel lists every picture without it, and Rise exports never include it.
- **Add practice and a quiz** to check understanding.

## What isn't imported

The dialog lists everything that was left out. Most often:

- Charts, SmartArt, equations and embedded objects in Office files (recreate them with a chart, process or image block).
- Videos and embeds (add a video or embed block).
- Pictures in the middle of a paragraph (put them on their own line before importing).
- Old .doc and .ppt files: save them as .docx or .pptx first.
- From Rise: Storyline blocks. The dialog lists anything it left out. Rise sections come through as section headings in the lesson menu.

## With an AI assistant

Ask your assistant to "import this document as a course". It uses `import_course`, which accepts the same formats as text, a file or a public link, and then improves the draft with the usual tools.
