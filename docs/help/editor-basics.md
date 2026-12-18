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


The top bar keeps the main actions in view: **Preview**, **Check**, **Comments**, **Collaborate**, **Share** and **Export**. Occasional tools (**Find and replace**, **Snapshots**, **Source content** and **Help**) are in the **⋯ More** menu at its right end. In a narrower window the buttons shrink to icons (hover for their names). Below about 768 pixels wide, everything except **Preview** and **Export** moves into **⋯ More**; on a phone, **Undo** and **Redo** do too.

## Sections

Group lessons under headings in the course menu, as Rise's sections do. Select **Add section** below the lesson list: a new section (with a first lesson in it) appears after the current lesson, ready for you to type its heading. To group lessons you already have, open the first one's **⋯** menu and choose **Start a section here**. A lesson and the ones after it belong to its section until the next section starts; drag lessons to move them between sections. Click a heading to rename it; the **×** beside it removes the heading (its lessons stay). Sections don't change lesson numbers, progress or tracking; learners see the headings in the menu and on the cover. Rise courses keep their sections when imported.

## Working with blocks

Click a block to select it. Its toolbar lets you drag it (grip), open its settings, move it up or down, duplicate it, **save it as a template**, or delete it.

- **Layout** switches the block's design (for example a statement's *bold*, *rule*, *band* or *marker*) without losing content.
- **Content** holds every field, including ones you can't type on the canvas (image alt text, quiz answers, links).
- **Style** sets the background, width, spacing and the entrance animation. Spacing is a step (0, S, M, L, XL) or **Custom**: an exact number of pixels from 0 to 200 for the top and bottom. Blocks with a heading also have **Below the heading** (S, M or L) for the space between the heading and the content. For the background, pick one of the theme's surfaces or any **custom colour**: text, links and buttons on it are adjusted automatically so they stay readable. A block can also have a **background image**, with the background colour washed over it; **Colour over the image** sets how strongly (below 70%, text can be hard to read, and **Check** says so).

## Drag in images, video and audio

Drag files from your computer straight onto the lesson. A blue line shows where they'll go: let go and each image, video (MP4, WebM) or audio file (MP3, M4A, OGG, WAV) becomes its own block there, in the order you dragged them. Other kinds of file are skipped. Each block shows its upload's progress and fills in when it's done; you can keep working meanwhile. Video and audio get a first title from the file name, and images need their alt text written in the block's settings (**Check** reminds you).

To replace a file instead, drag one file onto the middle of a block of the same kind: the block lights up, and its file is swapped. Its alt text, caption and settings are kept.

**Undo** takes back a whole drop at once. Large video (up to 1 GB) and audio (up to 300 MB) is sent in parts, so a dropped connection picks up where it stopped: keep the page open until it finishes.

## Manage blocks

To work on several blocks at once, choose **Manage blocks** above the lesson. Every block becomes a checkbox: click blocks to tick them, or Shift-click to tick a run of them. Then:

- **Duplicate**: copies of the ticked blocks go after the last one (and become the selection).
- **Move to…** or **Copy to…** another lesson: the blocks go to the end of it, in order.
- **Style**: give them all the same background surface and top and bottom spacing.
- **Save as template**: reuse them in this or any other course.
- **Delete**.

Each action is a single undo step. <kbd>Ctrl</kbd>+<kbd>A</kbd> ticks every block, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicates the ticked ones, <kbd>Delete</kbd> deletes them, and <kbd>Esc</kbd> or **Done** leaves the mode.

## Lists you can paste

Fields that hold a list (answer choices, list items, sorting items, survey choices and so on) have **Paste list**: paste lines of text and each line becomes an item. Colour fields have an **eyedropper** (in Chrome and Edge) to pick a colour from anywhere on screen.

## Find and replace

<kbd>Ctrl</kbd>+<kbd>H</kbd> (or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>, or **Find and replace** in the header's **⋯ More** menu) finds text across the whole course: its title, lesson titles and every block's content. Options: **Match case** and **Whole words**. The dialog lists each place the text appears; replace in one place, or **Replace all** as one undo step. Links, ids and file paths are never touched. Quiz lessons and question banks aren't searched: edit those in the quiz editor.

## Version history (snapshots)

**Snapshots** (in the header's **⋯ More** menu) lists the course's saved versions. **Save snapshot** keeps the course as it is now under a name you choose. CourseForge also saves one automatically before every restore. **Restore** puts the course back to a snapshot for everyone editing it (the current state is saved first, so a restore can be undone by restoring that). Each course keeps its 50 most recent snapshots.

## Formatting text

Select text to get the formatting toolbar: bold, italic, underline, highlight, link, **Glossary term**, **Link to lesson**, **Footnote** and lists. See [Glossary and footnotes](/help/glossary-footnotes).

## Undo and saving

Everything saves automatically and live; the header shows **Saved**. Undo and redo cover every kind of change you make, but only yours: undo never reverts a co-editor's or an AI assistant's work. To go back further, restore a [snapshot](#version-history-snapshots).

## Editing together

Several people can edit a course at once. Their avatars appear in the header, and a coloured outline with their name marks the block each one is on. AI assistants appear the same way, labelled **(AI)**.

## Keyboard shortcuts

| Keys | Does |
|---|---|
| <kbd>/</kbd> | Insert a block below the selected one |
| <kbd>↑</kbd> <kbd>↓</kbd> | Select the previous or next block |
| <kbd>Alt</kbd> + <kbd>↑</kbd> <kbd>↓</kbd> | Move the selected block |
| <kbd>Ctrl</kbd> + <kbd>D</kbd> | Duplicate the selected block |
| <kbd>Delete</kbd> | Delete the selected block |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | Undo |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> or <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Redo |
| <kbd>Ctrl</kbd> + <kbd>H</kbd> or <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Find and replace |
| <kbd>Esc</kbd> | Deselect |

On a Mac, use <kbd>⌘</kbd> for <kbd>Ctrl</kbd>. Block shortcuts don't fire while you're typing in a text field. You can hide the hints under the lesson in [your preferences](/help/your-account).

## Preview

**Preview** opens the learner view beside your edits (it updates live) with **Desktop**, **Tablet** and **Mobile** sizes. Close it with <kbd>Esc</kbd>.

## Link to a block

Select **Copy link to block** (the chain icon on a block's toolbar) to copy a link to that block, such as `#/lesson/l2/b7`. Select text in any block, add a link and paste it: learners who follow it go straight to that block, in this lesson or another.

## Images and charts

- Images open full screen when learners click them, including the pictures in tabs, accordions, process steps and labeled-graphic markers. Turn off **Zoom** in the block's settings to keep them still.
- Line charts can be drawn **smooth** instead of straight (**Curve** in the chart's settings).

