---
title: The editor
summary: The canvas, block toolbar and settings, the outline, undo, live co-editing and keyboard shortcuts.
section: Getting started
order: 3
---

## The three panes

- **Lessons** (left): the outline, plus **Question banks** and **Glossary and notes**.
- **The lesson canvas** (middle): the real course, editable in place.
- **Block settings** (right): the selected block's layout, content and style. Close it with **×**; reopen it with the settings button on the block toolbar.

![Block settings: layout, then content and style tabs.](/help/inspector.png "Block settings")


The top bar keeps the main actions in view: **Preview**, **Check**, **Comments**, **Collaborate**, **Share for review** and **Export**. Occasional tools (**Find and replace**, **Snapshots**, **Source content** and **Help**) are in the **⋯ More** menu at its right end. In a narrower window the buttons shrink to icons (hover for their names). Below about 768 pixels wide, everything except **Preview** and **Export** moves into **⋯ More**; on a phone, **Undo** and **Redo** do too.

## Sections

Group lessons under headings in the course menu, as Rise's sections do. Select **Add section** below the lesson list: a new section (with a first lesson in it) appears after the current lesson, ready for you to type its heading. To group lessons you already have, open the first one's **⋯** menu and choose **Start a section here**. A lesson and the ones after it belong to its section until the next section starts; drag lessons to move them between sections. Click a heading to rename it; the **×** beside it removes the heading (its lessons stay). Sections don't change lesson numbers, progress or tracking; learners see the headings in the menu and on the cover. Rise courses keep their sections when imported.

## Working with blocks

Click a block to select it. Its toolbar lets you drag it (grip), open its settings, move it up or down, duplicate it, **save it as a template**, or delete it. Its **⋯ More block actions** menu has **Copy**, **Cut** and **Paste after this block** (see [Copy and paste blocks](#copy-and-paste-blocks)).

- **Layout** switches the block's design (for example a statement's *bold*, *rule*, *band* or *marker*) without losing content.
- **Content** holds every field, including ones you can't type on the canvas (image alt text, quiz answers, links).
- **Style** sets the background, width, spacing and the entrance animation. Spacing is a step (0, S, M, L, XL) or **Custom**: an exact number of pixels from 0 to 200 for the top and bottom. Blocks with a heading can put it at the start, center or end. They also have **Below the heading** (S, M or L) for the space between the heading and the content. For the background, pick one of the theme's surfaces or any **custom color**: text, links and buttons on it are adjusted automatically so they stay readable. A block can also have a **background image**, with the background color washed over it; **Color over the image** sets how strongly (below 70%, text can be hard to read, and **Check** says so).

## Drag in images, video and audio

A new video, audio, embed, Storyline, attachment or interactive video block has its **Upload** button or link box right on the page: upload a file, paste a link, or drop a file on the block. **Cancel** stops an upload that's under way.

![An empty video block: Upload a video, or a box for a YouTube or Vimeo link.](/help/media-starter.png "An empty video block")

You can also drag files from your computer straight onto the lesson. A blue line shows where they'll go: let go and each image, video (MP4, WebM) or audio file (MP3, M4A, OGG, WAV) becomes its own block there, in the order you dragged them. Other kinds of file are skipped. Each block shows its upload's progress and fills in when it's done; you can keep working meanwhile. Video and audio get a first title from the file name, and images need their alt text written in the block's settings (**Check** reminds you).

To replace a file instead, drag one file onto the middle of a block of the same kind (attachments and Storyline too): the block lights up, and its file is swapped. Its alt text, caption and settings are kept.

**Undo** takes back a whole drop at once. Large video (up to 1 GB) and audio (up to 300 MB) is sent in parts, so a dropped connection picks up where it stopped: keep the page open until it finishes.

## Copy and paste blocks

Copy blocks and paste them into another lesson, another course, or a course open in another browser tab, as you would in Rise.

1. Select a block (or tick several in [Manage blocks](#manage-blocks)). If you're typing in it, press <kbd>Esc</kbd> first: that leaves the text and keeps the block selected.
2. Press <kbd>Ctrl</kbd>+<kbd>C</kbd> to copy, or <kbd>Ctrl</kbd>+<kbd>X</kbd> to cut. The block menu (**⋯** on the block toolbar) has **Copy** and **Cut** too.
3. Open the lesson to paste into, in this course or any other, and select the block the copies should follow. Press <kbd>Ctrl</kbd>+<kbd>V</kbd>, or choose **Paste after this block** in its menu. With no block selected, they go at the end of the lesson.

![A block's More block actions menu: Copy, Cut and Paste after this block, with their shortcuts.](/help/block-menu.png "Block menu")

The pasted blocks are new copies with their own ids, and the first one is selected. A paste (or a cut) is one undo step: <kbd>Ctrl</kbd>+<kbd>Z</kbd> takes it back.

What comes along:

- **Images, video, audio and files** keep working: they stay where they were uploaded, and every course on this Carmia can use them.
- **Question banks** a knowledge check draws from are added to the course, unless it already has them.
- **Glossary terms and footnotes** the text links to are added too. If the course already defines the same term, the pasted text links to that entry instead of adding it twice.
- **Links to lessons** (buttons, triggers, text links) still point at the lessons of the course you copied from. When you paste into another course, a message says so, and **Check** lists the links to point at a lesson here.

A message also tells you when something doesn't fit where you pasted. For example, **Continue** buttons don't show in a [Training Deck](/help/training-decks), and blocks copied from another Carmia server, or a newer version, can't be pasted. Copy that course's blocks by exporting it and importing it instead.

The copied blocks also go on your computer's clipboard as text. Pasting into an email or a document gives you their words. While you're typing in a block or a field, <kbd>Ctrl</kbd>+<kbd>C</kbd> and <kbd>Ctrl</kbd>+<kbd>V</kbd> copy and paste text as usual, and so does copying text you've highlighted with the mouse.

AI assistants copy blocks between courses with `copy_blocks` (see the [MCP tool reference](/help/mcp-reference)).

## Manage blocks

To work on several blocks at once, choose **Manage blocks** above the lesson. Every block becomes a checkbox: click blocks to tick them, or Shift-click to tick a run of them. Then:

- **Copy**, **Cut** and **Paste**: the [block clipboard](#copy-and-paste-blocks). Paste puts the blocks after the last ticked block (or at the end of the lesson), and the pasted blocks become the selection. Use it to copy blocks into another course.
- **Duplicate**: copies of the ticked blocks go after the last one (and become the selection).
- **Move to…** or **Copy to…** another lesson: the blocks go to the end of it, in order.
- **Style**: give them all the same background surface and top and bottom spacing.
- **Save as template**: reuse them in this or any other course.
- **Delete**.

![Manage blocks with two blocks ticked: the bar has Copy, Cut, Paste, Duplicate, Move to, Copy to, Style, Save as template and Delete.](/help/manage-blocks-clipboard.png "Manage blocks")

Each action is a single undo step. <kbd>Ctrl</kbd>+<kbd>A</kbd> ticks every block, <kbd>Ctrl</kbd>+<kbd>C</kbd>, <kbd>X</kbd> and <kbd>V</kbd> copy, cut and paste, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicates the ticked ones, <kbd>Delete</kbd> deletes them, and <kbd>Esc</kbd> or **Done** leaves the mode.

## Tables

Point at a cell, or click in it, and buttons appear on the table's edges:

- The button at the start of the **row**: insert a row above or below, duplicate it, move it up or down, clear it or delete it.
- The button at the top of the **column**: the same for the column.
- **+** at the bottom and at the side: add a row or a column at the end.

From the keyboard, press <kbd>Alt</kbd>+<kbd>F10</kbd> in a cell to go to the row's button, then an arrow key for the column's. <kbd>Esc</kbd> goes back to the cell.

![A table with the menu of its third row open: insert above or below, duplicate, move, clear and delete.](/help/table-tools.png "Row menu")

To fill a table from Excel, Google Sheets, Word or a web page, copy the cells there, click the cell to start from and paste. The table grows to fit, up to 60 rows and 8 columns. Each change is one undo step.

## Lists you can paste

Fields that hold a list (answer choices, list items, sorting items, survey choices and so on) have **Paste list**: paste lines of text and each line becomes an item. Color fields have an **eyedropper** (in Chrome and Edge) to pick a color from anywhere on screen.

## Find and replace

<kbd>Ctrl</kbd>+<kbd>H</kbd> (or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>, or **Find and replace** in the header's **⋯ More** menu) finds text across the whole course: its title, lesson titles and every block's content. Options: **Match case** and **Whole words**. The dialog lists each place the text appears; replace in one place, or **Replace all** as one undo step. Links, ids and file paths are never touched. Quiz lessons and question banks aren't searched: edit those in the quiz editor.

## Version history (snapshots)

**Snapshots** (in the header's **⋯ More** menu) lists the course's saved versions. **Save snapshot** keeps the course as it is now under a name you choose. Carmia also saves one automatically before every restore. **Restore** puts the course back to a snapshot for everyone editing it (the current state is saved first, so a restore can be undone by restoring that). Each course keeps its 50 most recent snapshots.

## Formatting text

Select text to get the formatting toolbar. It works in body text, lists, table cells, quotes, questions, flashcards, and in headings, names, captions and chart titles.

- **Paragraph style** (Normal, Heading 2 to 5), **Font** and **text size**. Fonts are the theme's heading and body fonts, your organization's own from the [font library](/help/font-library), the built-in ones and Google Fonts. The course carries the files, so the words look right everywhere, even if you change the theme later. If a brand kit locks its fonts, only the theme's two are offered.
- **Bold**, **italic**, **underline**, **strikethrough**, **text color** and **highlight**. Your brand's colors come first. If a color would be hard to read on its background, learners get the nearest one that isn't.
- **Align**: left, center, right or justify.
- **Lists**, and **Move in** or **Move out** to indent.
- **Line height**, **letter spacing**, **subscript** and **superscript**.
- **Link**: a web address or an email. A website opens in a **New tab**, a **New window** (a smaller window over the course; phones open a tab) or the **Same tab** (learners leave the course, and Back returns to it). Select a link and choose **Link** to change it.
- **Language**, **Glossary term**, **Link to lesson** and **Footnote**.
- **Formula** puts math in a sentence. Write it in LaTeX, such as `x^2` or `\frac{a}{b}`, with buttons for common symbols and a preview. You can also type it between two dollar signs: `$$x^2$$`. Select a formula to change it. For one on its own line, use the **Math** block.
- **Select all the text** selects everything in the field.
- **Clear formatting** goes back to the block's own look. Links, terms, footnotes and languages stay.

![The Link panel: a web address, and Opens in with New tab, New window and Same tab.](/help/link-panel.png "The Link panel")

In headings, names and captions, lists, terms and footnotes aren't offered: they're one line. Titles of accordion sections, tabs, steps and sorting categories are plain text. Text you paste from Word or a web page keeps its bold, italic, links and lists, and takes on your course's look for the rest.

## Undo and saving

Everything saves automatically and live; the header shows **Saved**. Undo and redo cover every kind of change you make, but only yours: undo never reverts a co-editor's work. To go back further, restore a [snapshot](#version-history-snapshots).

### Undo AI change

When an AI assistant has changed the course, **Undo AI change** (a sparkle and an arrow) appears beside Undo and Redo. It says what the assistant did last, when, and who it was working for. **Undo this change** takes it back, and the change before it is next.

- What people have changed since stays as it is. If the assistant rewrote a heading and a paragraph and you've reworded the paragraph, only the heading goes back.
- Pressed it by mistake? **Undo** (<kbd>Ctrl</kbd>+<kbd>Z</kbd>) brings the assistant's change back.
- Changes can be undone for 30 days, by anyone who can edit the course. Carmia keeps the last 100 for each course.
- Updated images and the course's language aren't listed. Images have their own review, where you can put the old one back.

## Editing together

Several people can edit a course at once. Their avatars appear in the header, and a colored outline with their name marks the block each one is on. AI assistants appear the same way, labeled **(AI)**.

## Keyboard shortcuts

| Keys | Does |
|---|---|
| <kbd>/</kbd> | Insert a block below the selected one |
| <kbd>↑</kbd> <kbd>↓</kbd> | Select the previous or next block |
| <kbd>Alt</kbd> + <kbd>↑</kbd> <kbd>↓</kbd> | Move the selected block |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> | Copy the selected block (or the ticked blocks in Manage blocks) |
| <kbd>Ctrl</kbd> + <kbd>X</kbd> | Cut the selected block (or the ticked blocks) |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> | Paste copied blocks after the selected block, or at the end of the lesson |
| <kbd>Ctrl</kbd> + <kbd>D</kbd> | Duplicate the selected block |
| <kbd>Delete</kbd> | Delete the selected block |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | Undo |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> or <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Redo |
| <kbd>Ctrl</kbd> + <kbd>H</kbd> or <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Find and replace |
| <kbd>Esc</kbd> | Stop typing in a block (it stays selected); press again to deselect |

On a Mac, use <kbd>⌘</kbd> for <kbd>Ctrl</kbd>. Block shortcuts don't fire while you're typing in a text field: there, <kbd>Ctrl</kbd>+<kbd>C</kbd>, <kbd>X</kbd> and <kbd>V</kbd> work on text. You can hide the hints under the lesson in [your preferences](/help/your-account).

## Preview

**Preview** opens the learner view beside your edits (it updates live) with **Desktop**, **Tablet** and **Mobile** sizes. Close it with <kbd>Esc</kbd>.

## Link to a block

Select **Copy link to block** (the chain icon on a block's toolbar) to copy a link to that block, such as `#/lesson/l2/b7`. Select text in any block, add a link and paste it: learners who follow it go straight to that block, in this lesson or another.

## Images and charts

- Images open full screen when learners click them, including the pictures in tabs, accordions, process steps and labeled-graphic markers. Turn off **Zoom** in the block's settings to keep them still.
- Line charts can be drawn **smooth** instead of straight (**Curve** in the chart's settings).

