---
title: Using CourseForge courses in Moodle
summary: Which package to upload, the Report to the LMS setting that decides how retries work, and what Moodle records.
section: Sharing and publishing
order: 23.5
---

These notes come from testing CourseForge packages in Moodle 5.3 (November 2026), using Moodle's own SCORM activity with its default settings.

## Which package?

| Package | In Moodle |
|---|---|
| **SCORM 1.2** | **Recommended.** Status, score, attempts and resume all work. |
| **SCORM 2004** | Works the same way. |
| **Live package (SCORM 1.2)** | Works: the course loads from CourseForge, and Moodle records results as usual. |
| **xAPI and cmi5** | Moodle core doesn't play them. They need a plugin (such as Logstore xAPI, or a cmi5 activity plugin). |

## Adding the course

1. In the Moodle course, turn **Edit mode** on and choose **Add an activity or resource → SCORM package**.
2. Give it a name, and under **Package** add the ZIP from **Export → LMS package…**.
3. Select **Save and display**.

To update the course later, edit the activity's settings and replace the package file.

## Retries: choose how failing is reported

This setting matters most in Moodle. In CourseForge, open **Export → LMS package…** and look at **Report to the LMS as**.

- **Passed / Incomplete (recommended for Moodle).** A learner who fails the quiz stays *incomplete*, so Moodle keeps the attempt open. When they come back, the course picks up where they left off, and they can retry just the questions they missed. Moodle records the new score on the same attempt.
- **Passed / Failed.** Moodle treats a failed attempt as finished. If the learner simply opens the course again, Moodle opens it in **review mode** and saves nothing. The course tells them so on its cover and above the quiz. To try again for a score, the learner ticks **Start a new attempt** on the activity page before selecting **Enter**. The new attempt starts from the beginning, and with Moodle's default grading (*Highest attempt*) the better result counts.

If you want Moodle to start a new attempt automatically after a failure, set the activity's **Attempts management → Force new attempt** to *When previous attempt completed, passed or failed*.

## What learners see

- The course plays inside the activity page. Moodle's frame is narrow, so the course uses its compact layout: the lesson menu sits behind the ☰ button and **Exit course** is in the top bar. Moodle can also open the course in its own window (**Appearance → Display package**), where it has room for the full layout.
- Moodle shows its own table of contents beside the course. With a single-page CourseForge course it only lists the course itself, so you can hide it under **Appearance → Display course structure in player**.
- Learners are greeted by name when they return and pick up where they left off.

## Reports

- The activity page shows each learner their attempts, the grade for each, and the grade reported to the gradebook.
- **Reports** on the activity lists every learner's attempts with status and score; open an attempt to see the details the course reported.
- The grade goes to the Moodle gradebook as a percentage.
