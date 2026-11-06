---
title: Administration: settings, courses, AI access and the audit log
summary: Organisation settings and security policies, managing every course, AI access, and the audit log.
section: Administration
order: 51
---

**Admin** in the sidebar (owners only) has six sections: Overview, Members, Courses, AI access, Audit log and Settings. **Overview** shows members, courses, storage, sessions active today, open review links, AI tokens and failed sign-ins in the last 24 hours, plus recent activity.

## Settings

![Admin → Settings.](/help/admin-settings.png "Settings")

### Organisation

The **name** and **logo** shown at the top of the sidebar and on the sign-in page.

### Sign-in and sessions

| Setting | Default | Notes |
|---|---|---|
| Minimum password length | 10 | Applies when passwords are next set. |
| Stay signed in for | 30 days | Applies to new sign-ins. |
| Sign out after inactivity | off | Hours without activity before a browser is signed out. |
| Lock sign-in after failed attempts | 10 | Locks that email for 15 minutes. 0 turns it off. |

### Review links

- **Allow review links**: turning this off also stops existing links from opening.
- **Require a password** on new links.
- **Maximum expiry** for new links (0 allows links that never expire).

### AI assistants

- **Allow AI assistants**: off stops every token and connection immediately; on again restores them.
- **Viewers can connect AI assistants** (always read-only).

## Courses

**Admin → Courses** lists every course, with its owner, last edit, review links and comments. Filter by title or owner, open a course, **transfer** it to another member, or **delete** it (type the title to confirm; this also deletes its review links and comments).

## AI access

Every connected assistant and personal token, with its member and when it was last used. **Revoke** any of them. Suspended members' tokens are marked.

## Audit log

The audit log records sign-ins and failed sign-ins, lockouts, sign-outs, password changes and resets, member and role changes, suspensions and removals, course creation, deletion, transfer and export, review links, AI tokens, templates and settings changes, with who, when, and from which IP address.

![Admin → Audit log.](/help/admin-audit.png "Audit log")

Filter by text (a course, an email), by category or action, by member and by date. **Export CSV** downloads the filtered log for your records or a SIEM. Entries are kept indefinitely and survive the deletion of the member or course they mention.
