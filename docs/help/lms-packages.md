---
title: Export to your LMS (SCORM, xAPI, cmi5)
summary: Which standard to choose, the tracking settings, and how to test and troubleshoot a package.
section: Sharing and publishing
order: 22
---

**Export → LMS package…** builds a package your learning platform can import, with tracking. To update a course without re-uploading it, use a [live package](/help/live-packages). A course with translations can go into one package in every language: see [Multi-language courses](/help/multi-language-publishing).

![Export for an LMS: the standard and the tracking settings.](/help/lms-dialog.png "LMS package")

## Which standard?

| Standard | Choose it when |
|---|---|
| **SCORM 1.2** | You're not sure. Nearly every LMS supports it. One status, one score. |
| **SCORM 2004** | Your LMS supports it and you want completion and pass/fail reported separately, plus progress. Packages are 4th edition; pick **3rd** or **2nd edition** under **SCORM 2004 edition** for an older LMS that rejects 4th (resume data then stays under 4,000 characters, as those editions require). |
| **cmi5** | Your LMS supports it. The modern standard: xAPI statements with clear LMS rules. |
| **xAPI (Tin Can)** | You have a Learning Record Store and want detailed records outside an LMS. |

All four have been verified in SCORM Cloud.

## Tracking settings

These are saved with the course, so every export uses them.

- **Learners finish by**: *Viewing lessons* (choose how many under **Lessons to view**), *a quiz result* (choose which quiz), or *a Storyline block* (choose which one). With a Storyline block, the content's own completion, pass or fail and score are reported. See [Storyline content](/help/media#storyline-content) for how to publish it.
- **Report to the LMS as**: the status pair: Complete / Incomplete, Passed / Incomplete, Passed / Failed or Complete / Failed. Use a *Passed* option when a quiz decides the result.
- **Show an "Exit course" button**: learners can close the course from inside it.
- **Start fresh on every launch (don't resume)**: ignore where the learner left off.
- **Reset progress after updates**: when you upload a newer package of the course to the LMS (to replace the old one), learners who had started on the old one begin again and are told the course was updated. A completion or score the LMS already recorded is kept. Off, learners keep their progress, matched by lesson.
- **Hide the cover page (open on the first lesson)**: the LMS already shows the course's title, so learners go straight in.
- **Only load in an LMS**: someone who opens the package's files directly (outside an LMS) sees a message instead of the course, so the course can't be passed around without tracking.

## What gets reported

- Status, score and time spent; resume position (learners pick up where they left off).
- **Quiz answers, question by question**, as interactions: choice, fill-in, matching, sequencing, numeric, rating and long text. Practice knowledge checks aren't reported to SCORM (they're practice), but are sent to xAPI/cmi5 LRSs.
- Ratings and reflections are reported as *neutral* (they have no right answer).
- Confidence ratings go to xAPI/cmi5 as a result extension.

## Testing

Before you roll a course out, upload the package to a test area of your LMS, or to SCORM Cloud (free trial), and go through it as a learner: fail the quiz, exit, come back, pass. Check the status, score and resume.

Using LearnUpon? See [Using Carmia courses in LearnUpon](/help/lms-learnupon) for the package to choose and the module settings that matter.

## Troubleshooting

| Problem | Try |
|---|---|
| Status stays *incomplete* | Check **Learners finish by**: with *Viewing lessons*, learners must reach the end of the lessons set in **Lessons to view**. With a quiz, they must take it. |
| Status is *failed* but should be *incomplete* | Choose the Passed/Incomplete pair. |
| A learner retries and passes, but the LMS keeps the old result | The LMS closed the failed attempt (Moodle reopens it in review mode). Choose Passed/Incomplete, or have learners start a new attempt. See the Moodle and LearnUpon articles. |
| Learners start from the beginning | Make sure **Start fresh on every launch (don't resume)** is off, and that the LMS lets learners resume attempts. |
| Course doesn't open | Re-export and upload the whole zip; don't unzip it first. Some LMSs need SCORM 1.2 even if they list 2004. |
| xAPI statements missing | Check the LRS endpoint and credentials in your LMS's launch settings. |
