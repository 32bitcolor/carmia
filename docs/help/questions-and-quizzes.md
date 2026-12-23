---
title: Questions and quizzes
summary: Knowledge checks, nine question types, quiz lessons, question banks (including a shared library), confidence ratings and pre-tests.
section: Questions and practice
order: 1
---

## Knowledge checks and quizzes

- A **Knowledge check** block is ungraded practice inside a lesson: learners answer, get feedback and can try again.
  - **Tries after the first** sets how often they can try again: none, 1 to 10, or no limit.
  - **After they answer, show** sets what they see: the right answer straight away, only whether they were right, or nothing. Normally the right answer shows once they have it or run out of tries.
  - **Correct** and **Incorrect answer color** replace the theme's. Carmia adjusts them if they'd be hard to read.
  - Turn on **Must answer correctly** to hold learners until they get it right. The lesson isn't finished, the lessons after it stay closed and any Continue below waits. They can always try again, and the question says so.
  - If a **Continue** below needs the right answer, learners can keep trying until they get it, whatever the limit.
- A **Quiz** lesson is scored: one question at a time, then a results screen with a score, a review and (optionally) a retry. Its result can decide whether the course is passed in your LMS.

Both use the same questions, so you can move questions between them and draw them from **question banks**.

## Question types

{{question-kinds}}

Switch a question's type with the buttons at the top of the question; its text is kept and the new type's fields are filled in with an example.

![The quiz editor: settings on the right, questions in the middle.](/help/quiz-editor.png "A quiz lesson")

## Writing good questions

- Test the lesson's goal, not trivia.
- Make wrong answers plausible: common misconceptions work best.
- Use **feedback** to explain *why*, for right and wrong answers. A choice can carry its own feedback.
- Avoid "all of the above" and trick wording.

## Quiz settings

| Setting | What it does |
|---|---|
| Passing score | Percent needed to pass (only scored questions count). |
| Attempts (including the first) | How many tries (0 = unlimited). Rise's "Quiz retries: 2" is 3 attempts; "None" is 1. |
| Include in lesson count | On: the quiz is numbered with the lessons ("Lesson 3 of 5") and counts towards progress. Off: it sits outside the numbering. |
| Continue button style | After the quiz, the standard next-lesson card, or a Continue button on the results. |
| Timer (minutes) | A time limit; unanswered questions count as wrong when time runs out. |
| Learners can have more time | On a timed quiz, learners can open **Need more time?** before they start and choose time and a half, double, or no limit. When time is nearly up, a warning offers a few more minutes, as often as they need. On by default, because some people need longer to read or answer. Turn it off only when the limit is part of what the quiz measures, such as a certification exam. |
| Timer display | Remaining, Elapsed, Elapsed / total, or hidden. Learners can also hide the timer with its Hide button. |
| Show feedback | After each question, or only on the results. |
| Reveal answers | After each question: reveal all answers (mark the right ones), show selected (only whether the learner's own picks were right), or hide all answers. |
| Answer colors | The colors for right and wrong answers. Carmia adjusts them if needed so they stay readable. |
| Answer review after the quiz | When the results' review shows the right answers: always, after passing, or never. |
| Retry missed only | A retry asks only the questions answered wrongly; right answers carry over. |
| Require pass | Learners can't move on until they pass. |
| Shuffle | Shuffle questions and/or answers. |
| Pre-test | Lessons that are marked complete when the learner passes (see below). |

### Per question

- **Feedback**: *Correct / incorrect* (a message for each outcome, plus any feedback written on the answer picked), *Any response* (one message whatever the answer), or *By choice* (the feedback written on each answer the learner picked).
- **Video** and **Audio**: like Rise's question media. Add a YouTube or Vimeo link or upload a video (with captions or a transcript), and an audio file with a transcript. They show above the answers.

## Question banks

**Question banks** (in the lesson list) are pools of questions. A quiz can **draw** a number of random questions from a bank on every attempt, and a knowledge check can show one random question from a bank. Banks make retakes different each time.

### The shared question library

Banks you want to reuse live in the **Question banks** library (in the sidebar), shared with your whole team. In a course, open **Question banks** and choose **Add from library**: the course gets its own copy, so it plays, exports and reports to your LMS without depending on the library.

- **You decide when a course updates.** When someone improves a library bank, courses using it show **Update available**. Nothing changes under a live course until its author clicks **Update this course's copy**.
- **Edit in one place.** A bank that came from the library is read-only in the course. Use **Edit in library**, or **Unlink** to turn it into a course-only bank you can edit freely.
- **Share what you've written.** On a course-only bank, **Save to library** shares it and links the course's bank to the new library bank.
- Question ids stay the same everywhere, so a learner's missed-question retries and your LMS reports line up across courses that share a bank.
- Anyone who can edit courses can edit a library bank. Only its creator (or an owner) can delete it, and courses that already use a deleted bank keep their copies.

## Confidence ratings

Turn on **Confidence** on a scored question to ask "How sure are you?" (Guessing, Fairly sure, Certain) before learners submit. The quiz review flags answers the learner was certain of but got wrong: the misconceptions worth revisiting. Confidence is reported to xAPI and cmi5 LRSs.

## Pre-tests

Put a quiz **before** the lessons it covers and tick those lessons under **Pre-test: lessons completed by passing**. Learners who already know the material pass and skip ahead; the quiz intro tells them how many lessons they can skip.

## Ratings and reflections

Rating (likert) and reflection questions have no right answer. They show "Thanks for your response" instead of right or wrong, are never retried, and don't count towards a score. In LMS reports they appear as *neutral* interactions. For anonymous feedback on the course itself, use a [Survey block](/help/surveys) instead: its results are collected for you rather than sent to the LMS as quiz answers.
