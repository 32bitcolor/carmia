---
title: Administration: settings, courses, AI access and the audit log
summary: Organisation settings and security policies, managing every course, AI access, and the audit log.
section: Administration
order: 51
---

**Admin** in the sidebar (owners only) has seven sections: Overview, Members, Courses, AI access, [Screen capture](/help/screen-capture), Audit log and Settings. **Overview** shows members, courses, storage, sessions active today, open review links, AI tokens and failed sign-ins in the last 24 hours, plus recent activity.

## Settings

![Admin → Settings.](/help/admin-settings.png "Settings")

### Organisation

The **name** and **logo** shown at the top of the sidebar and on the sign-in page, and the **time zone** used for schedules (such as [scheduled screenshot refreshes](/help/screen-capture#scheduled-runs)).

### Sharing

**New courses are private** (on by default, like Rise): a new course is visible only to its author until it's shared or moved into a team folder. Off: everyone in the organisation can see new courses. Owners can open every course either way. See [Folders, sharing and shortcuts](/help/folders-and-sharing).

### Sign-in and sessions

| Setting | Default | Notes |
|---|---|---|
| Minimum password length | 10 | Applies when passwords are next set. |
| Stay signed in for | 30 days | Applies to new sign-ins. |
| Sign out after inactivity | off | Hours without activity before a browser is signed out. |
| Lock sign-in after failed attempts | 10 | Locks that email for 15 minutes. 0 turns it off. |

### Sign in with Tavoro

Lets your team sign in with their [Tavoro](/help/sign-in-with-tavoro) account. Paste the connection key from Tavoro's **Settings → Connected apps**; type `-` to disconnect. Then choose whether people can **only sign in with Tavoro**, whether to **create accounts for new Tavoro members**, whether **roles follow Tavoro**, and the role new accounts get. See [Sign in with Tavoro](/help/sign-in-with-tavoro).

### Review links

- **Allow review links**: turning this off also stops existing links from opening.
- **Require a password** on new links.
- **Maximum expiry** for new links (0 allows links that never expire).

### Image library

**Flag images as stale after** (90 days by default): images older than this are marked *Stale* in **Images**. Screenshots count from when a capture or refresh last checked them; other images from when they were uploaded. See [The image library](/help/media#the-image-library).

### Notifications

Every notification appears in each person's **Notifications** in the sidebar. They can also go out by email and to Slack:

| Kind | Who gets it |
|---|---|
| Images to review | The course's owner and organisation owners, after a screenshot refresh updates a course. |
| Screenshot refresh problems | Organisation owners and whoever started the run, when screenshots couldn't be captured. |
| Review comments | The course's owner, and members earlier in the conversation, when someone comments or replies. |
| Courses shared with you | The person a course is shared with (or whose access changes). |

- **Send email notifications**: emails each person, unless they've turned that kind off in [their account](/help/your-account#notifications). Email needs the server's `SMTP_URL` and `MAIL_FROM` (see [Self-hosting](/help/self-hosting)); **Email me a test** checks it.
- **Slack incoming webhook**: in Slack, add the **Incoming Webhooks** app to a channel and paste the address it gives you. It's stored encrypted and never shown again; type `-` to remove it. Choose which kinds to **Post to Slack** (one message per event, to the whole channel), then **Post a test to Slack**.

### AI assistants

- **Allow AI assistants**: off stops every token and connection immediately; on again restores them.
- **Viewers can connect AI assistants** (always read-only).

## Courses

**Admin → Courses** lists every course, with its owner, last edit, review links and comments. Filter by title or owner, open a course, **transfer** it to another member, or **delete** it (type the title to confirm). This deletes the course for good, with its review links and comments, and can't be undone. To delete a course recoverably, its owner uses **Delete…** on the Courses page instead, which keeps it on the **Deleted** tab for 30 days.

## AI access

Every connected assistant and personal token, with its member and when it was last used. **Revoke** any of them. Suspended members' tokens are marked.

## Audit log

The audit log records sign-ins and failed sign-ins, lockouts, sign-outs, password changes and resets, member and role changes, suspensions and removals, course creation, deletion, transfer and export, review links, AI tokens, templates and settings changes, with who, when, and from which IP address.

![Admin → Audit log.](/help/admin-audit.png "Audit log")

Filter by text (a course, an email), by category or action, by member and by date. **Export CSV** downloads the filtered log for your records or a SIEM. Entries are kept indefinitely and survive the deletion of the member or course they mention.
