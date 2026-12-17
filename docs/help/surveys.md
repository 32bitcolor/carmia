---
title: Surveys
summary: Ask learners for their opinion with rating scales, faces, choices and written answers, and see the results.
section: Building courses
order: 15
---

A **Survey** block asks for opinions, not right answers: nothing is marked, and it never affects a learner's score. Use it at the end of a course ("How useful was this?") or between lessons to hear how things are landing.

## Questions

Add the questions you need (up to 30), each one of six kinds:

| Kind | Learners… |
|---|---|
| **Scale** | pick a number from 1 to 2–10, with a label at each end (for example *Not useful* … *Very useful*) |
| **Sentiment** | pick a face, from negative to positive: five faces by default, or two to four. Give each face a label to show under it (Bad, Fair, Great) |
| **Choice** | pick one option |
| **Multi** | pick any number of options |
| **Short** | write up to 300 characters |
| **Long** | write up to 5,000 characters |

Turn on **Required** for questions learners must answer before **Submit** works: they're told how many are missing and each one is marked. Change the button's text with **Submit label**, and write the **Thanks** message shown afterwards. **Paste list** fills a question's options from lines of text.

Every kind works by keyboard and screen reader. Once submitted, a survey stays submitted for that learner on that device.

## Results

Responses are collected through [live packages](/help/live-packages) and [share links](/help/share-links): learners' answers go back to your CourseForge server, without names, emails or LMS ids. To see them, open **Export → LMS package → Live package → Survey results** (or go to the course's **Survey results** page). For each survey you get:

- a count per point and the average for scales and faces, and a count per option;
- every written answer;
- **Download CSV** with one row per response, for a spreadsheet.

Full LMS packages (SCORM, xAPI and cmi5) also report each answer to the LMS as a survey interaction with no right or wrong result, so LMS reports that list interactions show them too.
