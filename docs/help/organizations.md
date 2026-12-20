---
title: Organizations
summary: One Carmia can host many organizations, each with its own members, courses and settings. Switch between yours, start one, and (for operators) approve, create and suspend them.
section: Administration
order: 49
---

A Carmia install can hold **many organizations**. Each one has its own members, courses, folders, brand kits, font library, image library, bulk imports, review and share links, LMS connections, single sign-on, AI access, audit log and settings. People in one organization can't see or reach anything in another, and links (review, share, live session) only ever open what they were made for.

Every organization lives at the same address: there's no separate web address per organization. On web.carmia.io you sign in at web.carmia.io, whichever organization you work in. A self-hosted Carmia starts with one organization and works exactly as before: nothing to set up.

## Being in more than one organization

One account (one email and password) can belong to several organizations, with a different role in each: an owner in your own, a viewer in a client's.

- **Switch** from the menu under your name, bottom left. The list shows every organization you're in; the one you're working in is checked. Choosing another takes you to its home page.
- **Links switch for you.** Open a link to a course in another of your organizations (from an email, say) and Carmia switches to that organization and opens it.
- When someone adds you to their organization with your existing email, you **keep your password**: you'll just find the new organization in the menu.
- Your name, email and password belong to your account, not to an organization. If you're in more than one, an organization's owners can't change them, reset your password or sign you out everywhere. Each organization can still change your role, suspend you there or remove you, which leaves your other organizations as they were.

## Single sign-on on a shared install

Each organization connects its own identity provider in **Admin → Single sign-on**, and gets a **sign-in name** there (for example `acme-learning`). On a Carmia with several organizations, the sign-in page asks for that name before sending people to their provider. The provider's **Login URL** (for the app's tile in its user portal) already includes it: `/auth/sso/start?org=acme-learning`. Changing the sign-in name changes that URL, so update your provider's app too.

Someone signed in through an organization's single sign-on works in that organization only. If an organization allows passwords for owners only, members can't use a password to open it.

## Starting an organization

When sign-up is open, anyone can visit **/signup** and ask for an organization:

1. They fill in the organization's name, a sign-in name (suggested from the name and checked as they type), their name, work email and a password (typed twice).
2. They're taken to a **status page** and emailed a link to it: *Request received → Approved → Ready to use*.
3. An operator approves it. They're emailed, and **sign in with the email and password they chose**: they're the new organization's owner, and invite their team from **Admin → Members**. If they already had a Carmia account with that email, they sign in with that account (the password from the form is ignored) and find the new organization in the menu under their name.

Only a hash of the password is kept, until the organization is created or the request is declined. Declined requests are emailed, with your reason if you give one.

Abuse protection: every request waits for an operator; a hidden form field drops most bots; each network address can send 3 requests an hour and each email 3 a day; common names (`admin`, `api`, `www`, `login` and so on) are reserved, and you can add your own with `ORG_RESERVED=name1,name2`.

## Operators: Admin → Organizations

An install's **operators** look after every organization on it. The first account made on a new Carmia is its operator (an upgrade makes the existing owners operators). Operators see **Admin → Organizations**:

- **Sign-up requests** (when sign-up is on): **Approve** creates the organization straight away; **Decline…** asks for an optional reason to send.
- **All organizations**, with members, courses, owner and status.
- **Create an organization**: its name, sign-in name and owner. An owner who's new to Carmia gets a one-time password, shown once (they choose their own when they first sign in). An existing account becomes the owner with its own password.
- **Suspend…** an organization (with an optional reason, for operators). Its members can't open it: people in other organizations land in one of those, the rest are signed out. Its AI connections, review, share and live links, LMS launches, SCIM and scheduled work all stop. Nothing is deleted: **Reactivate** brings it all back. You can't suspend the organization you're working in.

Operators are told about new requests and backup problems in their notifications.

## Turning sign-up on

Sign-up is **off** unless the server's `.env` has:

```
ORG_SIGNUP=1
```

(`TENANT_SIGNUP=1`, its earlier name, works too.) With it off, only operators create organizations. Nothing else needs setting up: no extra DNS, servers or containers.

## Nightly backups

Once a night (from 3 o'clock server time) the host agent (`deploy/tenants/agent.py`, run as the `courseforge-tenants` service) backs up the install's **database**, which holds every organization, to `~/backups/nightly/<name>/`, keeping the newest 7 of each. The files are readable only by the deploy user. `~/backups/nightly/STATUS` shows the last night's results. If any database wasn't backed up, the install's operators are notified, and the night shows in **Admin → Audit log** either way.

- Change the hour, how many to keep, or the free-space floor with `BACKUP_HOUR`, `BACKUP_KEEP` and `BACKUP_MIN_FREE_GB` in `/etc/courseforge-tenants.env`. Below the floor (2 GB by default), a backup is skipped (and reported) instead of filling the disk.
- To back up right away: `python3 ~/courseforge/deploy/tenants/agent.py --backup-now`.
- These are databases only: uploads (images, videos, source files) aren't included.

### A copy off the server

A server that dies takes its backups with it. Set `NAS_TARGET` (and `NAS_PORT`, `NAS_KEY`) in `/etc/courseforge-tenants.env`, and each night, after the dumps, the agent copies all of `~/backups` there over SSH with rsync. A failed copy is reported like a failed backup. The copy only adds and updates files, so the far side keeps older dumps that the server has already pruned.

Lock the key down on the far side, so the server can only add files to one folder. It can't open a shell, read anything back or delete anything:

```
# ~/.ssh/authorized_keys on the backup host
command="rrsync -wo -no-del /path/to/courseforge-backups",restrict ssh-ed25519 AAAA… courseforge-backups
```

SSH ignores keys when the home folder is writable by group or others, so check that it's `755` or tighter.

Installs set up by the older per-address sign-up (one install per organization) are still backed up, and restore the same way:

```bash
cd ~/tenants/<name>
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env stop studio collab
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env exec -T db \
  pg_restore -U courseforge -d courseforge --clean --if-exists < ~/backups/nightly/tenant-<name>/tenant-<name>-<date>.dump
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env up -d
```

For the main install, run the same `pg_restore` with `docker compose exec -T db …` in `~/courseforge`.
