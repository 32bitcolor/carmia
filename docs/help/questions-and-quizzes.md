---
title: Questions and quizzes
summary: Knowledge checks, nine question types, quiz lessons, question banks, confidence ratings and pre-tests.
section: Building courses
order: 12
---

## Knowledge checks and quizzes

- A **Knowledge check** block is ungraded practice inside a lesson: learners answer, get feedback and can try again.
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
| Attempts | How many tries (0 = unlimited). |
| Retry missed only | A retry asks only the questions answered wrongly; right answers carry over. |
| Time limit | Minutes; unanswered questions count as wrong when time runs out. |
| Feedback | After each question, or only at the end. |
| Reveal | When the review shows the right answers: always, after passing, or never. |
| Require pass | Learners can't move on until they pass. |
| Shuffle | Shuffle questions and/or answers. |
| Pre-test | Lessons that are marked complete when the learner passes (see below). |

## Question banks

**Question banks** (in the lesson list) are pools of questions. A quiz can **draw** a number of random questions from a bank on every attempt, and a knowledge check can show one random question from a bank. Banks make retakes different each time.

## Confidence ratings

Turn on **Confidence** on a scored question to ask "How sure are you?" (Guessing, Fairly sure, Certain) before learners submit. The quiz review flags answers the learner was certain of but got wrong: the misconceptions worth revisiting. Confidence is reported to xAPI and cmi5 LRSs.

## Pre-tests

Put a quiz **before** the lessons it covers and tick those lessons under **Pre-test: lessons completed by passing**. Learners who already know the material pass and skip ahead; the quiz intro tells them how many lessons they can skip.

## Ratings and reflections

Rating (likert) and reflection questions have no right answer. They show "Thanks for your response" instead of right or wrong, are never retried, and don't count towards a score. A quiz made only of them is a survey. In LMS reports they appear as *neutral* interactions.
