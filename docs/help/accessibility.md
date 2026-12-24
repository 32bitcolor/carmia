---
title: Accessibility and the course check
summary: What Carmia does for you, what authors still need to do, and how the Check panel helps.
section: Review and share
order: 2
---

Carmia targets **WCAG 2.2 AA**, for the editor and for every course.

## What's handled for you

- **Contrast**: text and button colors are solved on every background, in light and dark.
- **Keyboard**: every block and interaction works without a mouse, with visible focus.
- **Screen readers**: blocks use real headings, buttons, lists and form controls; results, changes and new scenes are announced.
- **Motion**: animations respect the learner's "reduce motion" setting, and courses have their own **Reduce motion** switch.
- **Learner preferences**: dark mode and reduced motion are one click away in every course.
- **Structure**: lessons have one main heading; skip links and landmarks are built in.
- **Time limits.** On a timed quiz, learners can choose extra time or no limit, and add minutes when time is nearly up. Authors can turn this off for an exam (**Learners can have more time**, in the quiz settings).

## What authors need to do

1. **Alt text** on every meaningful image; mark purely decorative images *Decorative*.
2. **Captions and transcripts** for video, **transcripts** for audio.
3. **Link text** that makes sense on its own ("Download the checklist", not "click here").
4. **Plain language**: short sentences, one idea per paragraph, terms in the [glossary](/help/glossary-footnotes).
5. **Hotspot regions**, **embeds** and **code blocks** need clear labels or titles.
6. Don't rely on color alone, for example "the items in red".
7. **Custom canvases** are read top to bottom, left to right. If that isn't the order they make sense in, set a [reading order](/help/canvas#reading-order) in the canvas editor.

## The Check panel

**Check** in the editor runs the course check: the same one AI assistants use.

![The Check panel: issues grouped by severity. Click one to go to the block.](/help/check-panel.png "Check course")

It looks for:

- **Must fix**: missing alt text, video without a title, broken links to lessons or URLs, questions with no right answer, scenarios learners can't finish, glossary or footnote links to entries that don't exist, empty lessons.
- **Should fix**: lessons that are very long, unreachable scenario scenes, quizzes drawing more questions than a bank holds.
- **Suggestions**: missing feedback on questions, walls of text, a missing course description.

Click an issue to jump to its lesson and block. Aim for **Ready to publish** (no must-fix issues) before you export.

### Describe every picture in one place

When pictures have no alt text, **Add alt text** at the top of the panel opens every picture in the course beside a box for its description: the cover, blocks, quiz questions and question banks. Work straight down the list, and press **Enter** to go on to the next picture. Tick **Decorative** for a picture that adds nothing to the words around it. When the same picture is used elsewhere, one button describes it there too. It's also in the editor's **⋯** menu, as **Alt text**.
