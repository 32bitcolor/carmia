---
title: Preview, review links and comments
summary: See the course as learners do, collect feedback from people without an account, and work through comments.
section: Review and share
order: 1
---

## Preview

**Preview** shows the real learner experience, on **Desktop**, **Tablet** or **Mobile**. It updates live as you edit. Close it with <kbd>Esc</kbd>.

## Review links

To get feedback on a video, PDF or image that isn't part of a course, see [Reviewing videos, PDFs and images](/help/file-review).

**Share for review**, at the top of the editor, creates a review link: a snapshot of the course that anyone with the link can open, without an account.

![Review links: a password and an expiry are optional.](/help/review-dialog.png "Share for review")

- Add an optional **password** (at least 8 characters) and an **expiry** (7, 30 or 90 days).
- Reviewers enter their name, then click (or tap) the comment pin on any block to leave a comment. On a phone the course fills the screen and comments open in a panel from the bottom.
- When they've finished, reviewers click **Review complete**. The course owner and whoever made the link get a notification saying who finished and how many comments they left. A reviewer can **Reopen** their review to keep going.
- Reviewers see a published version, not your live edits. **Publish latest changes as version N** publishes the course as it is now to the same link. Earlier versions are kept: reviewers pick one from the **Version** menu at the top to read it (comments go on the current version), and every comment shows the version it was made on.
- **Turn comments off** on a link to stop new comments while keeping it open, for example once a review round has closed: reviewers can still read the course and the conversation. **Turn comments on** reopens it.
- **Turn off** a link when the review is over. Owners can require passwords or a maximum expiry for every link in [Admin → Settings](/help/admin-settings).

## Request a review

To ask particular people, open **Share for review**, then **Request review** on a link. Enter their email addresses, an optional message (what to look at) and an optional due date, then **Send requests**. Each person gets an email with their own invite link: their email is filled in for them, and they see your message and the due date before they start.

The list under the form shows where everyone has got to: **Invited**, **Reviewing** (they've opened it), **Done** or **Overdue**, with how many comments each has left. Reviewers click **Review complete** when they've finished, and you get a notification. People who haven't finished get a reminder email the day before the due date; if the date passes, you're told who is still to finish. Use the copy button to send someone their invite link another way, and **×** to withdraw an invite.

If your Carmia can't send email (no mail server is set up), requests are still created: copy each person's invite link and send it yourself. Password-protected links still need the password, so send it separately.

## Comments

**Comments** in the editor header opens every comment on the course. Comments are pinned to blocks; open a thread to reply, **Resolve** it when it's done, or **Reopen** it. While the panel is open, pins on the canvas show how many open comments each block has. A reply from a reviewer reopens a resolved thread. The download button at the top of the panel exports every comment and reply as a CSV spreadsheet, with its lesson, block, author, review link, status and date.

Viewers can comment too, so a viewer role is a good fit for subject-matter experts inside your organization.

## Suggested wording

Reviewers can propose new wording instead of describing it. This is especially useful for **translations**: send a review link for the translated course to a native speaker, and they fix the text in place.

1. The reviewer selects a block's comment pin, then **Suggest new wording**.
2. If the block has several texts (a heading and body, or tabs), they choose one under **Text**. The current wording is filled in, and they edit it. Paragraphs and list items are one line each. Texts with bold, italic or links can't be edited this way (they say "has formatting"), so reviewers describe those changes in a comment.
3. They can add a reason under **Why (optional)**, then **Post suggestion**.

![The review room: a reviewer suggests new wording for a block's body text in a French translation, with a reason.](/help/review-suggestion.png "Suggest new wording")

In the editor's **Comments** panel, the suggestion shows the current text crossed out above the suggested text. Select **Apply suggestion** and the text changes in the course. The thread is resolved with a reply saying it was applied, so the reviewer sees it was taken. On a translation, the text goes in the same way as an XLIFF import, so it survives the next import of the translation, too. Republish the review link to show reviewers the change.

![A suggestion in the editor's Comments panel: the current text crossed out, the suggested text below it, and Apply suggestion.](/help/apply-suggestion.png "Apply suggestion")

If the text has changed since the reviewer made the suggestion, Carmia says so and doesn't apply it; check the block, then select **Apply anyway** or resolve the thread. Suggestions are included in the comments CSV export. AI assistants see them in `list_review_comments` and apply them with `apply_review_suggestion`.
