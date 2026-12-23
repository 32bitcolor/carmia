---
title: LMS links (LTI 1.3)
summary: Connect Moodle, Canvas, Blackboard, Brightspace or another LMS once, then add courses straight from the LMS with no package to upload. Grades go to the LMS gradebook.
section: Learning platforms
order: 3
---

**LTI 1.3** connects Carmia to your LMS. Once it's connected, instructors add Carmia courses from inside the LMS, the way they'd add any external tool. Learners open the course there, without signing in to Carmia. Their result goes to the LMS gradebook. There's no package to download, upload or re-upload when the course changes.

Use it instead of an [LMS package](/help/lms-packages) when your LMS supports LTI 1.3 (also called LTI Advantage). Most do: Moodle, Canvas, Blackboard, Brightspace (D2L), Sakai, Schoology and others.

## Connect your LMS (owners)

1. Go to **Admin → LMS connections** and choose **Make a registration link**.
2. Give the link to your LMS admin. It works once, within 7 days.
3. They paste it into the LMS's tool registration:
   - **Moodle:** Site administration → Plugins → Activity modules → External tool → Manage tools. Paste it in **Tool URL** and choose **Add LTI Advantage**, then activate the tool.
   - **Canvas, Blackboard, Brightspace and others:** look for LTI Advantage **dynamic registration**.
4. The LMS registers Carmia, and it appears under **Admin → LMS connections**.

![Admin → LMS connections: a registration link, a connected Moodle, and the tool details for connecting by hand](/help/admin-lti.png)

If your LMS can't use a registration link, set Carmia up by hand. Register it in the LMS with the **Tool details** shown on the same page (login URL, redirect URL, keyset URL). Then copy the LMS's details into **Connect by hand**.

## Disconnect an LMS

**Disconnect** next to an LMS in **Admin → LMS connections** stops its Carmia courses from opening and stops results going to its gradebook. Nothing is deleted. Choose **Reconnect** to switch it on again: learners carry on where they were.

## Offer a course to your LMSs

In the course, choose **Export → LMS link (LTI)…** and then **Offer to LMSs**. The course is now in the list instructors pick from. It's the published version. Changes you make afterwards reach learners when you choose **Publish update**, in every LMS at once. **Turn off** stops the course from opening anywhere.

![The LMS link dialog: the course offered to LMSs, with Results, Publish update and Turn off](/help/lti-dialog.png)

## Add a course in the LMS (instructors)

Add an activity and choose the **Carmia** external tool. Then choose **Select content** (in Moodle) or the tool's content picker. Carmia lists the courses offered to LMSs. Pick one and choose **Add course**. The LMS makes a grade column for it, out of 100.

## What learners get, and the gradebook

- Learners open the course in the LMS, and the LMS tells Carmia who they are (their name, and their email if the LMS shares it).
- Their place in the course is kept by Carmia, so they can carry on from another device.
- When they finish, their result goes to the gradebook. A quiz score is sent as the grade. A course completed without a deciding quiz scores 100, and a failed one without a score scores 0. Until then the LMS shows the activity as in progress.
- **Results** in the LMS link dialog lists every learner with their progress, status and score. Survey answers appear in the course's survey results, as with share links and live packages.

## With an AI assistant

Assistants connected to Carmia can do the author's part: `offer_course_to_lms`, `publish_lms_link` after changes, `get_lms_link_results` to summarize how learners are doing, and `turn_off_lms_link`. `list_lms_links` also says which LMSs are connected. Connecting an LMS stays with owners in Admin → LMS connections.
