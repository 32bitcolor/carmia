---
title: Using Carmia courses in LearnUpon
summary: Which package to upload, the LearnUpon module settings that matter, and what LearnUpon reports.
section: Sharing and publishing
order: 23
---

These notes come from testing Carmia packages in a LearnUpon portal (October 2026; live packages December 2026).

## Which package?

| Package | In LearnUpon |
|---|---|
| **SCORM 1.2** | **Recommended.** Status, score, resume and question-by-question answers all work. |
| **SCORM 2004** | Works, but LearnUpon's question report doesn't cover SCORM 2004. |
| **xAPI (Tin Can)** | Works: status, pass/fail and resume. LearnUpon's question report covers SCORM 1.2 only. |
| **Live package (SCORM 1.2)** | Works the same as SCORM 1.2, and you publish updates from Carmia instead of replacing the module. |
| **cmi5** | Not supported. LearnUpon rejects the upload: it only reads `imsmanifest.xml` or `tincan.xml`. |

## Uploading

1. In LearnUpon, open the course, go to **Content** and choose **Add SCORM or Tin Can**, then **Upload file**.
2. Choose the ZIP from **Export → LMS package…**. LearnUpon recognizes the type by itself.
3. Open the module's settings (below), then publish the course.

To update a course later, use **Start replace process** on the module and upload the new ZIP. LearnUpon keeps learners' progress unless you tick *Don't want to retain this data*.

With a [live package](/help/live-packages) you upload once and never replace the module: publish updates from Carmia instead. In LearnUpon, a learner who finished a lesson before an update still has it finished afterward, a lesson added at the start shows up unfinished, and **Tell learners about updates** shows its notice inside LearnUpon's player. Passing the quiz after an update completes the course as usual.

## Module settings that matter

Open the module from the course's **Content** tab and look under **Advanced settings**.

- **Overwrite previous attempt?** Turn this **on**. With it off (LearnUpon's default), the first finished attempt is final: a learner who fails and then passes on a re-attempt still shows as *Failed*. Turned on, LearnUpon asks the learner to confirm before re-attempting and records the new result.
- **Complete module when?** Leave the default, *LMSFinish is received*.
- **Set a mastery/passing score**: leave it empty. The course's own quiz decides pass or fail.
- For **xAPI** packages, also turn **My Tin Can module is exam based** on, and turn **Open the module in a new window/tab?** off (browsers often block the new window).

## What learners see

- The course opens inside LearnUpon, under LearnUpon's **Save and exit** bar. Both that button and the course's own **Exit course** button save progress.
- Learners pick up where they left off, and the course greets them by name.
- When a learner fails the quiz and exits, LearnUpon marks the course *Course completion unsuccessful* and offers **Re-attempt**. The re-attempt keeps their progress and lets them retry just the questions they missed.

Choosing **Passed / Incomplete** under **Report to the LMS as** means a failing learner is reported as incomplete rather than failed, so LearnUpon doesn't close the attempt. We haven't tested this setting in LearnUpon yet.

## Reports

- The enrollment shows the status, and the module shows the SCORM score.
- **Reports → SCORM exams/interactions** (output: *Transcripts*) lists each quiz answer with the correct answer, for **SCORM 1.2 only**. LearnUpon's report doesn't support SCORM 2004.
- Questions appear under their Carmia question IDs, because SCORM 1.2 has no field for the question text.
- Ratings show *Correct choice? No*, because LearnUpon has no "neutral" result.
- Practice knowledge checks aren't reported: only quiz answers are.
