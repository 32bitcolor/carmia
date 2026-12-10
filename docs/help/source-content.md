---
title: Source content
summary: Attach reference files to a course (policies, decks, transcripts) so your team and AI assistants build from them.
section: AI assistants
order: 31
---

Source content is the material a course is built from: a policy, a slide deck, an SME interview transcript, a spreadsheet of figures. Attach it to the course and it stays with the course, for everyone working on it and for AI assistants connected to CourseForge. Learners never see it.

## Add files

In the editor, select **Source content** in the top bar (the stacked-pages icon; under **More** on narrow windows), then **Add files**. You can pick several at once, up to 95 MB each and 50 per course.

CourseForge reads the text of:

- **Word** (.docx), **PowerPoint** (.pptx), **PDF**, and **Rise exports** (.zip)
- **Excel** (.xlsx), row by row, and **CSV**
- **Text**, **Markdown**, **HTML**, JSON and XML
- **Captions and transcripts** (.vtt, .srt): just the spoken lines, without the timings

Audio, video and Storyline (.story) files are kept, but have no text to read: add a transcript alongside them. A scanned PDF (pictures of pages) has no text either.

Select **Text** to check what was read, the download button to get the original, and the bin to remove a file. Anyone who can open the course can read and download its source content; editors can add and remove it.

## How AI assistants use it

An assistant connected over MCP (see [Build courses with AI assistants](/help/ai-assistants)) can:

- **list_source_content**: see what's attached, with a short preview of each.
- **get_source_content**: read a file's text, a slice at a time for long documents.
- **add_source_content**: keep text with the course, such as notes or a transcript you pasted into the chat.

Try a prompt like *"Build a course from the password policy in this course's source content, with a knowledge check per section."* The assistant reads the file and keeps to its facts.
