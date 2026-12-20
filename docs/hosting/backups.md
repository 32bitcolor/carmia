<!-- Hosting docs: for whoever runs the server, not the in-app help center. -->

# Nightly backups (hosted server)

Once a night (from 3 o'clock server time) the host agent (`deploy/tenants/agent.py`, run as the `courseforge-tenants` service) backs up the install's **database**, which holds every organization, to `~/backups/nightly/<name>/`, keeping the newest 7 of each. The files are readable only by the deploy user. `~/backups/nightly/STATUS` shows the last night's results. If any database wasn't backed up, the owners of the install's first organization are notified, and the night shows in that organization's **Admin → Audit log** either way.

- Change the hour, how many to keep, or the free-space floor with `BACKUP_HOUR`, `BACKUP_KEEP` and `BACKUP_MIN_FREE_GB` in `/etc/courseforge-tenants.env`. Below the floor (2 GB by default), a backup is skipped (and reported) instead of filling the disk.
- To back up right away: `python3 ~/courseforge/deploy/tenants/agent.py --backup-now`.
- These are databases only: uploads (images, videos, source files) aren't included.

## A copy off the server

A server that dies takes its backups with it. Set `NAS_TARGET` (and `NAS_PORT`, `NAS_KEY`) in `/etc/courseforge-tenants.env`, and each night, after the dumps, the agent copies all of `~/backups` there over SSH with rsync. A failed copy is reported like a failed backup. The copy only adds and updates files, so the far side keeps older dumps that the server has already pruned.

Lock the key down on the far side, so the server can only add files to one folder. It can't open a shell, read anything back or delete anything:

```
# ~/.ssh/authorized_keys on the backup host
command="rrsync -wo -no-del /path/to/courseforge-backups",restrict ssh-ed25519 AAAA… courseforge-backups
```

SSH ignores keys when the home folder is writable by group or others, so check that it's `755` or tighter.

Separate installs from the older per-address sign-up (one install per organization, under `~/tenants`) are still backed up, and restore the same way:

```bash
cd ~/tenants/<name>
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env stop studio collab
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env exec -T db \
  pg_restore -U courseforge -d courseforge --clean --if-exists < ~/backups/nightly/tenant-<name>/tenant-<name>-<date>.dump
docker compose -p cft-<name> -f ~/courseforge/deploy/tenants/compose.yml --env-file .env up -d
```

For the main install, run the same `pg_restore` with `docker compose exec -T db …` in `~/courseforge`.
