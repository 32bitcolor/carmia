---
title: Share links and analytics
summary: Share a course as a public web link, with no LMS. Optionally ask learners for their name or email, then see who finished and how they scored.
section: Sharing and publishing
order: 22.7
---

A **share link** puts the course on the web at its own address. Anyone you send it to can take the course in their browser, with no LMS and no account. Progress, quiz scores and survey answers come back to Carmia, so you can see how it's going.

Use a share link for a quick pilot, a review with people outside your team, or a course that doesn't need an LMS. For courses that count towards records in an LMS, use an [LMS package](/help/lms-packages) or a [live package](/help/live-packages). A share link can also hold the course's translations, so learners pick their language: see [Multi-language courses](/help/multi-language-publishing).

## Create a share link

1. In the course editor, choose **Export → Share link…**.
2. Choose a **guestbook**:
   - **No guestbook:** learners start straight away. Results are anonymous, with one learner counted per browser.
   - **Ask for a name:** learners type their name before they start.
   - **Ask for a name and email:** for following up. Emails are shown only to organization owners and whoever created the link.
3. Optionally, set the **expected audience** (how many people you're sending it to; the completion rate is counted against this) and an **expiry date** (the link stops working at the end of that day).
4. Optionally, set a **password** (at least 8 characters). Learners enter it before the course opens; send it separately from the link.
5. Choose **Create share link**. The link is copied, ready to paste into an email or chat.

You can have several links for one course, for example one for each team you send it to, each with its own results.

### Passwords

A learner who enters the password stays signed in to that link on their browser for 30 days. To change or remove a password, open the link's **Settings**: changing it signs out everyone who entered the old one, so they need the new one. After too many wrong guesses from one network, the link makes them wait 15 minutes.

## Updating the course

A share link shows the course as it was when you created it. After making changes, choose **Publish update** next to the link in **Export → Share link…**. Learners get the new version the next time they open the link, and keep their progress. Under **Settings**, you can also tell returning learners about the update, or start them again from the beginning.

## Results

Choose **Results** next to a link to see:

- **Views:** how many times the course was opened.
- **Learners:** one per guestbook entry, or one per browser without a guestbook. A learner who comes back on the same browser resumes where they were and isn't counted twice.
- **Completion rate:** learners who finished (completed, passed or failed), out of the expected audience when you set one, or otherwise out of everyone who started.
- **Average score:** the average of each learner's best quiz score.
- One row per learner, with their status, progress and score, and **Download CSV** for a spreadsheet.

How learners did on each knowledge check and quiz question is in [Question results](/help/question-results). Survey answers from all of a course's links and live packages are in the course's [Survey results](/help/surveys). They're shown without names, even on a link with a guestbook.

The **Analytics** page in the sidebar brings this together for every course you can see: each share link and live package, its learners, completion and scores, and survey responses over the last 30 days. (Full LMS packages report only to their LMS, so they aren't counted here.)

## Turning a link off or deleting it

- **Turn off:** people who open the link are told the course has been withdrawn. Its results stay.
- **Delete…:** removes the link and everything it collected (progress, names, emails and survey answers). This can't be undone.

## With an AI assistant

Assistants connected over MCP can do all of this with `create_share_link`, `list_share_links`, `update_share_link` (including setting or removing a `password`), `publish_share_link` and `turn_off_share_link`. `get_share_results` gives them each learner's results, so you can ask, for example, "How is the safety course doing, and which lesson loses people?"

## Privacy

Share links aren't listed by search engines. Names and emails are visible only to people who can see the course (emails only to owners and the link's creator), and are deleted when the link is deleted. Tell learners why you're asking for their email.

### What learners are told

On a link without a guestbook, learners see a short notice the first time they open it: the course records their progress and answers anonymously so its authors can improve it. They can choose **Don't record my visit**, and then nothing about their visit is sent: they don't appear in Results, Question results or Survey results. The choice is remembered in their browser for that link, and the notice reminds them on later visits that they aren't being recorded. Browsers that send Global Privacy Control start out not recorded. The link's view count still goes up; it's a plain count with nothing about who viewed.

Guestbook links don't show the notice: learners there enter their name or email so that they are recorded.
