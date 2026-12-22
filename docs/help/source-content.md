---
title: Source content
summary: Attach reference files to a course (policies, decks, transcripts) so your team and AI assistants build from them.
section: AI assistants
order: 31
---

Source content is the material a course is built from: a policy, a slide deck, an SME interview transcript, a spreadsheet of figures. Attach it to the course and it stays with the course, for everyone working on it and for AI assistants connected to Carmia. Learners never see it.

## Add files

In the editor, select **Source content** in the top bar's **⋯ More** menu, then **Add files**. You can pick several at once, up to 95 MB each and 50 per course.

Carmia reads the text of:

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
- **check_against_source**: list what the source requires that the course leaves out, or says differently.

Try a prompt like *"Build a course from the password policy in this course's source content, with a knowledge check per section."* The assistant reads the file and keeps to its facts.

## Check that nothing important was dropped

When a course is built from a policy or a procedure, the details that get lost are often the ones that matter: a deadline, an exception, who to tell. Ask your assistant to *"check this course against its source"*. Carmia goes through the source for:

- what people **must** do, and **must never** do
- **deadlines**, limits and other figures
- **who to tell**, with email addresses and phone numbers
- **exceptions**, and what happens if a rule is broken

It then looks for each one in the course, and lists what's missing, what's only partly there, and where a figure or an address is different.

It compares words, not meaning, so read the list yourself. Something it can't find may be in the course in other words, and something it finds may still be explained badly. It recognizes duties in English, and figures and addresses in any language. It isn't a legal review: have someone responsible for the subject check a compliance course.

This check runs on your Carmia server. It doesn't use AI, and your documents aren't sent anywhere for it.
