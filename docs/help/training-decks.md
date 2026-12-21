---
title: Training Decks
summary: Build slides one at a time at 16:9 with your speaker notes underneath, then present them live with a presenter view, share them or export a PDF.
section: Building courses
order: 10.7
---

A **Training Deck** is a course shown as slides. Use it for a workshop, a briefing or a kickoff: present it live with your notes in a second window, send the link so people can go through it themselves, or export a PDF of the slides.

You build a deck with the same blocks as a course. The player shows them one slide at a time:

- **The title slide** comes from the cover: the course title, description, image and logo.
- **Each block is a slide.** To put several blocks on one slide (a heading and a list, say), select the first and turn on **Same slide as the next block** in its **Style**.
- **Lessons are sections.** A lesson with no blocks becomes a section slide with its title. Section names show in the slide list.
- **A quiz lesson is one slide.**
- Continue buttons don't show in a deck. **Check** points them out.

## Edit slide by slide

A deck opens in the **slide editor**: one slide at a time at 16:9, as it will look when you present, with its speaker notes underneath. Above the slide, a strip shows every slide in the section.

<!-- Screenshot: /help/deck-slide-editor.png, made by apps/studio/tests/help-screens.mjs ("deck-slide-editor"). Add it here as ![The slide editor: the section's slides in a strip, the current slide at 16:9 and its speaker notes underneath.](/help/deck-slide-editor.png "Slide editor") once it has been generated. -->

- **Edit in place.** Select text on the slide and type, or select a block for its toolbar and **Settings**, as in a lesson. The slide is shown smaller to fit your window; the block toolbars stay full size.
- **Move between slides** with the arrows next to the slide number, by choosing a slide in the strip, or with the keyboard (when you're not typing): **←** and **→**, or **Page Up** and **Page Down**. **Home** and **End** go to the first and last slide of the section. Going past the end of a section opens the next one.
- **Add a slide** with **Add slide** (in the bar or at the end of the strip) and pick the block it starts with. It goes after the current slide.
- **Add a block to a slide** with the **+** between its blocks. Anything you add with **+** stays on that slide (it's joined to the slide for you). Files dropped between blocks and templates you insert become new slides after this one.
- **Duplicate, delete or move a slide** with the buttons in the bar. In the strip you can also drag a slide to a new place, or select it and press **Alt+←** / **Alt+→** to move it, **Ctrl+D** (**Cmd+D** on a Mac) to duplicate it and **Delete** to delete it. Every change can be undone with **Ctrl+Z**.
- **Rename the section** in the box next to the view switch.
- A slide whose content is taller than 16:9 says so under the slide: it shrinks to fit when presented, and scrolls if it's much taller. Move some of it to another slide, or to the notes.
- Co-editors show up as a colored dot on the slide they're working on, and a **Notes** tag marks slides that have speaker notes.

To see every block of a section in one list (to use **Manage blocks**, say), switch the view to **Stacked** at the top left. There, a label above each block shows which slide it starts, and whether that slide has notes. The editor remembers which view you used last, in this browser.

## Create a deck

- **New course → Training Deck** starts a deck with example slides and notes to replace.
- To turn an existing course into a deck, open **Design** and choose **Format: Training Deck**. Switch back at any time: nothing is lost.
- Importing a PowerPoint? Tick **Import as a Training Deck**. Each slide becomes one slide, and its speaker notes come with it. See [Importing](/help/importing).
- AI assistants can build one too: ask for "a Training Deck" and they'll use `format: "deck"` with notes on each slide. They can also work slide by slide (list, add, move, duplicate and delete slides, and write a slide's notes) with the `manage_slides` tool.

## Speaker notes

In the slide editor, the **Speaker notes** panel is always open under the slide: type what you'll say while it's up. Drag the bar between the slide and the notes (or select it and press **↑** or **↓**) to make the notes taller or shorter; the editor remembers the height in this browser. Notes show in the presenter view, never on the slide. Leave a blank line between paragraphs. The notes belong to the whole slide, so in this view a block's **Settings** has no notes box of its own: its **Edit the slide's notes** button takes you to the panel.

In the stacked view, select a block and type in **Speaker notes**, under its content in **Settings**. A slide made of several blocks has one set of notes: the presenter view shows them all, one after another, and editing them in the notes panel keeps them together on the slide's first block.

Keep slides short (a heading and a few points, a statement, an image, a few numbers) and put the detail in the notes. **Check** warns about slides with too much text to read on a shared screen; long slides shrink to fit and then scroll.

## Present

Choose **Present** in the editor's toolbar. The deck opens in its own tab. Then:

- **Full screen** is in the toolbar at the bottom.
- **Presenter view** opens a second window with the current slide, the next one, your notes, a timer and the time. Put it on your own screen and the deck on the shared one. Moving in either window moves both. If nothing opens, allow pop-ups for the page. In a package published in several languages, the presenter view opens in the language the deck is showing (it doesn't ask), and switches when you change the deck's **Language**.
- Move with the arrow keys, Page Up/Down, Space, or the buttons; Home and End go to the first and last slide. **All slides** lists every slide by section, to jump anywhere.

Each time you present for a minute or more (or ask the room a question), **Analytics → Presented live** records who presented, when, for how long, how many of the slides were shown, and whether the presenter view was open. Only the **Present** button records sessions. Share links, exports and the preview don't.

## Ask the room (live questions)

While you present, a slide with a **multiple-choice knowledge check** (one answer or several) can become a live question for the audience:

1. On that slide, choose **Ask the room** (the broadcast icon in the deck's toolbar).
2. A panel shows where to join (your Carmia address followed by `/join`), a six-letter **code** and a **QR code**. People open the address on their phones and type the code, or scan the QR code. They don't need an account, and their answers are anonymous.
3. The bars fill in as people answer. They can change their answer until you show it.
4. Choose **Show the answer** to mark the right one, on the screen and on every phone. Answering stops then. **Hide the answer** takes it off again.
5. Close the panel, or move to another slide, to end the question. Phones wait for the next one. One code lasts the whole presentation, and it stops working when you close the deck.

The question and its answers appear on phones in the deck's language, the same words that are on the screen. To run a session in another language, open that translation of the course and present it.

Knowledge checks drawn from a question bank, and other question types (fill in the blank, matching and so on), can't be asked live.

Afterwards, **Analytics → Presented live** shows how many live questions each presentation asked. Open it to see how the room answered each one.

## Sharing and exporting

A deck exports and shares like any course:

- **Share link**, web, and LMS packages play it as slides. Learners move at their own pace, and the deck resumes where they were. A section is complete when its last slide has been shown.
- On a phone held upright, slides fit the screen width and scroll, and learners swipe between them.
- **PDF** prints one slide per page at 16:9, with slide numbers. Interactions print with everything revealed, and quizzes print as a list of questions.
