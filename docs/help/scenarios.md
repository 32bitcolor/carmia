---
title: Branching scenarios
summary: Build conversations and decisions with the scenario map, a cast with expressions, and variables that change the ending.
section: Questions and practice
order: 2
---

A **Scenario** block is a short story where the learner's choices lead to different scenes and endings: a difficult conversation, a customer call, a safety decision. It's the most memorable kind of practice.

## The scenario map

Select a scenario block and choose **Open scenario map** in its settings.

![The scenario map: scenes as cards, choices and branches as links. Problems are flagged on the cards.](/help/scenario-map.png "The scenario map")

- Each **card** is a scene. Its rows are the learner's choices (or, for a decision, its conditions).
- **Connect** a choice by dragging from its dot onto any scene card. Drop it on empty space instead to create the next scene, already connected.
- **Add** scenes, decisions and endings from the toolbar. **Arrange** lays everything out from the start scene.
- Select a card to edit it in the side panel. **Make this the start** and **Delete scene** are there too; deleting a scene also cleans up the links that pointed to it.
- The header lists **problems**: scenes nobody can reach, loops with no way to an ending, decisions without a fallback. Click one to go to that scene.

Everything on the map can also be done in the side panel, so the map works by keyboard.

## Scenes, choices and endings

- A **scene** has text (what happens or what the character says) and up to four **choices**. A choice can show **feedback** before moving on.
- A scene with no choices is an **ending**. Mark it good, neutral or bad; learners can try again from the start.
- Give scenes short **labels** so the map is easy to read. Labels aren't shown to learners.

## The cast

In **Cast and variables**, add characters once, with a picture per expression: neutral, happy, concerned, upset and surprised. **More expressions** adds Rise's finer poses (talking, asking, thinking, worried, confused, stressed, alarmed, angry and disappointed); a pose without its own picture uses the closest of the five, so you only add the ones you need. Rise imports bring every pose across. Each scene then picks who's speaking and how they look. Learners see the expression change, and screen readers hear it ("Maya (looks upset)").

Each scene also has:

- **Soften the background**: on, the picture is blurred a little so people and words stand out. Off shows it sharp.
- **The character says this**: turn it off when the words set the scene. The character is still shown, without their name on the words.
- **Narration**: audio for the scene, with a transcript.

A choice's feedback can have an **expression** of its own, so a character can look pleased or worried about what the learner just did. If the choice leads back to the same scene, its button says **Try again**.

## Variables and decisions

Variables are numbers that choices change, such as Trust, Score or Time.

1. Add a variable (for example *Trust*, starting at 1). Tick **Show** to display it to learners while they play.
2. On a choice, add an **effect**: *add* 2 to Trust, or *set* it to 0.
3. Add a **Decision** scene with **routes** such as "if Trust ≥ 3, go to *Good end*", plus an **otherwise** scene.

A decision with no text moves on straight away, so learners never see it. Write `{{Trust}}` in any scene's text to show the current value.

## Start card and chat style

Under **Intro** in the block's settings, give the scenario a start card: a heading, a line or two of text, an image and the start button's wording. Learners see it first and choose the button to begin. The editor always shows the scenes, so you can keep working on them.

Under **Layout**, **Chat** shows the character's photo in a column beside the conversation so far, as chat bubbles, with the learner's replies on the right. **Default** keeps one line of dialogue at a time over the scene's background.

## Tips

- Three to five decision points is plenty. Every branch doubles the writing.
- Make every choice reasonable. Obviously wrong options teach nothing.
- Use feedback to explain consequences, and an ending's text to summarize what went well or badly.
