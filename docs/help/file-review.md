---
title: Reviewing videos, PDFs and images
summary: Share a file on its own for review, outside a course, and collect comments at a moment in a video or pinned to a page or an image.
section: Review and share
order: 3
---

Not everything you need feedback on is a course. A storyboard as a PDF, a draft of a video, or a screen mockup can be shared for review on its own. Reviewers use a link and don't need an account, the same as [course review links](/help/preview-and-review).

## Share a file

1. Open **In review** and select **Review a file**.
2. Choose the file:
   - A video: MP4 or WebM, up to 1 GB.
   - A PDF: up to 200 MB.
   - An image: PNG, JPEG, WebP or GIF, up to 20 MB.
3. Optionally give it a title, a password (at least 8 characters) and an expiry date, then select **Share for review**.

Files over 95 MB are sent in parts. If your connection drops partway, the upload carries on from where it stopped, so keep the page open until it finishes.

The file opens on its own review page. Select **Copy link** and send the link to your reviewers. The organization's review link rules apply (**Admin → Settings**), for example a required password or the longest allowed expiry.

The file is only served through its review: reviewers have to open the link (and enter the password, if there is one) before they can see it.

![A PDF in review: the first page with a numbered pin, and the comment threads beside it.](/help/file-review.png)

## How reviewers comment

Reviewers enter their name, and optionally their email, then comment beside the file.

- **Video:** clicking in the comment box pauses the video and anchors the comment at that moment. Comments show as markers under the video. Selecting a comment jumps the video to its moment.
- **PDF:** click a spot on a page to pin a comment there. A comment written without clicking is on the page in view.
- **Image:** click a spot to pin a comment there.

To make a general comment instead, select **×** next to where the comment will go. Everyone with the link can see the whole conversation and reply in it.

## Work through the comments

**In review** lists the files you've shared, newest feedback first. A file's review page shows the file beside every comment. Anyone who can edit can reply, **Resolve** a thread when it's dealt with, or **Reopen** it. A reply reopens a resolved thread. **Open** shows the threads still to deal with, and **All** shows the resolved ones too.

You get a notification when someone comments on a file you shared, or replies in a thread you're in.

Select the download button to export every comment and reply as a CSV file, with where each comment is (time, page or pin).

## New versions

When you've made changes, select **New version** and upload the updated file. It has to be the same kind of file (a video for a video, and so on). Reviewers see the new version at the same link. Earlier versions stay available from the version menu and are read-only. Comments made on them keep their version number.

## Settings

The settings button on the review page changes the title, the password and the expiry. It can also stop reviewers commenting (they can still look at the file and read the conversation) or turn the link off so no one can open it. Only the person who shared the file, or an organization owner, can change these or delete the review. Deleting removes the file, its versions and all comments.

## With an AI assistant

Assistants can do all of this over MCP. `share_file_for_review` shares a file from a public web address. `get_file_review` reads the comments with their times, pages and pins, so an assistant can summarize the feedback or work through it. `add_file_review_version`, `add_file_comment`, `resolve_file_comment` and `update_file_review` cover the rest. See the [MCP tool reference](/help/mcp-reference).
