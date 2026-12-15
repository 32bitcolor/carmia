---
title: Hosted sign-up
summary: Let people ask for a CourseForge of their own. You approve each request, and your server starts a separate install for it.
section: Self-hosting
order: 62
---

With hosted sign-up on, anyone can visit **/signup** on your CourseForge and ask for one of their own. You approve each request by hand. Your server then starts a **separate install** for them at its own address, such as `fernwood.example.com`. Each install has its own database, uploads, members and settings, so nothing is shared between organisations.

![The sign-up page: organisation, address, name, work email, password and an optional note.](/help/hosted-signup.png "Sign-up")

## What the requester sees

1. They fill in their organisation, the address they'd like, their name, work email and a password (typed twice). The address is suggested from the organisation name and checked as they type: reserved and taken addresses are flagged.
2. They're taken to a **status page** and emailed a link to it. The page shows *Request received → Approved → Ready to use*.
3. When their install is ready, they're emailed. They **sign in at their own address with the email and password they chose**: they're its owner. Then they invite their team from **Admin → Members**.

Only a hash of the password is stored, the same way CourseForge stores every password. It is kept only until the install is ready, or until you decline the request.

If you decline, they're emailed, along with your reason if you give one.

## Approving requests

Owners are notified of each new request (in CourseForge, and by email if it's set up). Open **Admin → Hosted CourseForges**:

![Admin → Hosted CourseForges: requests waiting for approval, with Approve and Decline.](/help/hosted-tenants-admin.png "Hosted CourseForges")

- **Approve** starts the install. It usually takes a minute or two. The badge goes *Starting → Setting up → Live*.
- **Decline…** asks for an optional reason, which is sent to them.
- **Try again** appears if setting up failed. The error is shown on the request.
- **Remove…** takes an install down for good: its courses, members and uploads are deleted. A final database backup is kept on the server in `~/backups/tenants`. Type the address to confirm.

The page shows how many installs are in use against your limit. **Approve** is turned off when the server is full.

## Protection against abuse

- Every request waits for an owner. Nothing is created until you approve it.
- A hidden form field catches most bots, which are dropped without notice.
- Each network address can send 3 requests an hour, and each email address 3 a day.
- Common names (`www`, `admin`, `api`, `mail`, `login` and so on) are reserved. Add your own with `TENANT_RESERVED=name1,name2`.

## Setting it up

Hosted sign-up needs Docker on the server and a Cloudflare Tunnel for the tenant domain. Each install runs the images your main install has already built, so deploying the main install upgrades every tenant within a minute. Their databases are migrated as they restart.

**1. The main install's `.env`:**

```
TENANT_SIGNUP=1
TENANT_DOMAIN=example.com      # installs live at <name>.example.com
TENANT_MAX=5                   # each install needs roughly 600 MB of memory idle
TENANT_AGENT_SECRET=<32+ random characters>
```

**2. The agent's settings** go in `/etc/courseforge-tenants.env` (owned by the deploy user, `chmod 600`):

```
CF_MAIN_URL=http://127.0.0.1           # the main install's edge on this server
TENANT_AGENT_SECRET=<the same secret>
LAN_IP=10.0.1.39                       # this server's address, as the tunnel reaches it
CF_TOKEN=<Cloudflare API token: Cloudflare Tunnel Edit + DNS Edit on the zone>
CF_ACCOUNT=<account id>
CF_TUNNEL=<tunnel id>
CF_ZONE=<zone id of TENANT_DOMAIN>
```

**3. Start the agent:** copy `deploy/tenants/courseforge-tenants.service` to `/etc/systemd/system/`, then run `systemctl enable --now courseforge-tenants`. Follow it with `journalctl -u courseforge-tenants -f`.

For each approved request, the agent:

- writes the install's settings, with fresh secrets, to `~/tenants/<name>/.env`;
- starts the install as Docker Compose project `cft-<name>` on its own port (from 8101 up);
- waits for its health check;
- creates the requester's owner account in it, from the password hash;
- adds a DNS record and a tunnel route for the address;
- reports back, which emails the requester.

Removing an install undoes each of those steps.

## Nightly backups

Once a night (from 3 o'clock server time) the agent backs up the **database** of the main install and of every hosted install to `~/backups/nightly/<name>/`, keeping the newest 7 of each. The files are readable only by the deploy user. `~/backups/nightly/STATUS` shows the last night's results. If any database wasn't backed up, owners of the main install are notified, and the night shows in **Admin → Audit log** either way.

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

To restore one install's database from a dump:

```bash
cd ~/tenants/<name>
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env stop studio collab
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env exec -T db \
  pg_restore -U courseforge -d courseforge --clean --if-exists < ~/backups/nightly/tenant-<name>/tenant-<name>-<date>.dump
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env up -d
```

For the main install, run the same `pg_restore` with `docker compose exec -T db …` in `~/courseforge`.
