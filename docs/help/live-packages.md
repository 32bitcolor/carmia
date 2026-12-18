---
title: Live packages (update without re-uploading)
summary: Upload a small package to your LMS once, then publish course updates from CourseForge. Learners get them at their next launch.
section: Sharing and publishing
order: 22.5
---

A normal LMS package holds the whole course, so every change means exporting again and replacing the package in your LMS. A **live package** holds no course content. Each time a learner launches it, it loads the version you last published from your CourseForge server, inside the LMS, with tracking as usual.

![The LMS export dialog with Live package selected, listing two live packages with Publish update, download and Turn off buttons](/help/live-packages.png)

## Create one

1. Open the course and choose **Export → LMS package…**.
2. Under **Package**, choose **Live package**, then pick the standard (SCORM 1.2, SCORM 2004, cmi5 or xAPI) as you would for a full package.
3. Choose **Create live package**. A small ZIP downloads.
4. Upload it to your LMS once, exactly like a normal package.

You can make several live packages for one course: one per LMS, for example. Each one is listed in the dialog with its version, when it was published and how many times it has been launched. The download button gets the same ZIP again.

## Publish an update

Edit the course as usual. Nothing changes for learners until you choose **Publish update** on the package. From their next launch they get the new version, with the latest CourseForge player too.

- **Progress carries over.** Lessons are matched by their identity, not their position, so you can add, remove and reorder lessons. A learner who finished a lesson keeps it finished.
- **Tracking settings are published too** (how learners finish, the pass mark, the status pair). Changing them on a course that learners have already started can change their result at the next launch; do it before you roll the course out.
- **cmi5 and the pass mark.** A cmi5 LMS reads the pass mark from the package when you upload it. If you change the quiz's pass mark later, export a new package.

Two options on each package decide what returning learners see after an update. They take effect at the next launch, with no new upload:

- **Tell learners about updates**: a learner who started an earlier version sees "This course has been updated since your last visit." They can dismiss it.
- **Reset progress after updates**: a learner who started an earlier version starts again from the beginning, and is told why. Use it when an update changes the course so much that old progress no longer makes sense; otherwise progress carries over.

AI assistants can do the same with `create_live_package`, `list_live_packages` and `publish_live_package`.

## See how learners are doing

Under each package the dialog shows how many launches finished (passed or failed counts as finished), how many passed and the average score, for example "12 of 15 finished · 9 passed · average score 81%". The course player reports this itself as learners work, and it is **anonymous**: a random number made in the learner's browser for that launch, whether they finished or passed, how far they got and their best quiz score. It never includes a name, an email or an LMS id.

- **Your LMS is still the record.** Use these numbers to see how a course is doing; use your LMS for who completed what. A launch that is closed before its first save, or a learner whose network blocks the report, won't appear.
- **Browse and review modes don't count** (cmi5 lets a learner look without being tracked).
- **Packages you uploaded before this feature** report launches only. Download the package again and upload it to your LMS to get results.
- If Tavoro is connected, the same numbers appear on the course's card, on the content item and in Tavoro's **Reports → Learning**.

Which questions learners miss, and the wrong answer they pick most, is in [Question results](/help/question-results).

AI assistants see them in `list_live_packages` (`results`).

## Turn one off

**Turn off** stops a package for good: learners who launch it see that the course has been withdrawn. This can't be undone; create a new live package if you need one again.

## Things to know

- **Learners need to reach your CourseForge server.** The package loads the course from it at every launch. If the server can't be reached, learners see a message with a **Try again** button. For offline use or locked-down networks, use a full package.
- **Self-hosting on a private network.** If your LMS is in the cloud but CourseForge is only reachable inside your network, browsers may block the course or ask learners for permission to reach a local device. Serve CourseForge on a public HTTPS address for live packages.
- **Pictures and fonts come from your server.** They're cached by browsers, so later launches are fast.
- **Your LMS still keeps the records.** Status, score, answers and resume data are stored by the LMS exactly as with a full package.
