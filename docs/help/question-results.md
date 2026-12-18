---
title: Question results
summary: See which knowledge checks and quiz questions learners miss, and the wrong answer they pick most.
section: Sharing and publishing
order: 22.8
---

Like Rise's question analytics, **Question results** shows how learners did on every knowledge check and quiz question, so you can spot content that isn't landing.

## Where to find it

- **Analytics:** each share link and live package has a **Question results** link.
- A share link's results page links to it.
- **Export → LMS package → Live package → Question results.**

On the page, choose **All links** or one link at the top.

## What you see

Questions are listed **most-missed first**. For each one:

- **Right first try:** the share of learners who answered correctly the first time. Under 50% is red, under 75% amber.
- **Right eventually:** the share who got it right on some try (knowledge checks that allow retries, quiz retakes).
- **Learners** and **Answers** (every try counts as an answer).
- **Most-picked wrong answer**, and what share of the wrong answers it was. One wrong answer that most learners pick usually means the content, or the question itself, points them there.
- How many learners were **certain and wrong** on their first try (questions that ask for confidence).
- **Open in editor** goes straight to the knowledge check, or to the quiz lesson.

**Download CSV** gives a row per question.

## How it's collected

Answers come from [share links](/help/share-links), [live packages](/help/live-packages) and [LMS links](/help/lti). The player sends them in the background a moment after the learner answers, so learners never wait. They are **anonymous**, like [survey results](/help/surveys): a random id per learner, never a name, email or LMS id. Previews, review links and browse mode don't count. Full SCORM, xAPI and cmi5 packages report only to their LMS, so they don't appear here.

A question drawn from a question bank shows which bank it came from.

## With an AI assistant

`get_question_results` returns the same numbers (`link_id` narrows it to one link), so an assistant can suggest which questions or lessons to improve.
