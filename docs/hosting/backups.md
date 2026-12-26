<!-- Hosting docs: for whoever runs the hosted server, not the in-app help center. Self-hosters: docs/help/self-hosting.md. -->

# Nightly backups (hosted server)

Every night at 3 (server time) a systemd timer runs `deploy/backup/nightly.sh`. It saves the **database** (every organization), **uploads** (pictures, videos, fonts, captured screens) **source files** and **settings** (the server's `.env`) to `~/backups/nightly/<date>/`, checks that each part can be read back, and keeps the newest 7 nights. A night the server was off is made up at the next start.

How the night went is in `~/backups/nightly/STATUS` and in **Admin → Audit log** of the install's first organization. Its owners are notified when a backup fails or is skipped, **and when none has arrived for 36 hours**, so a job that stops running doesn't go unnoticed.

## Set it up

```bash
cd ~/courseforge
secret=$(openssl rand -hex 32)
echo "BACKUP_REPORT_SECRET=$secret" >> .env && docker compose up -d studio
echo "BACKUP_REPORT_SECRET=$secret" | sudo install -m 600 /dev/stdin /etc/carmia-backup.env
sudo cp deploy/backup/carmia-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now carmia-backup.timer
sudo systemctl start carmia-backup   # one now; then look at ~/backups/nightly/STATUS
```

`/etc/carmia-backup.env` also takes `BACKUP_KEEP` and `BACKUP_MIN_FREE_GB` (2 by default: below it, the night is skipped and reported instead of filling the disk).

**A backup holds this server's secrets.** `settings.env` has the key (`SESSION_SECRET`) that opens the single sign-on secret, app sign-ins and authenticator keys stored in the database. Without it they can't be recovered; with it and the database, anyone can read them. Keep every copy as private as the server itself.

## A copy off the server

A server that dies takes its backups with it. Set `NAS_TARGET=user@host` (and `NAS_PORT`, `NAS_KEY`) in `/etc/carmia-backup.env`, and each night all of `~/backups` is copied there over SSH with rsync. A failed copy is reported like a failed backup. The copy only adds and updates files, so the far side keeps older nights that the server has already pruned.

Lock the key down on the far side, so the server can only add files to one folder. It can't open a shell, read anything back or delete anything:

```
# ~/.ssh/authorized_keys on the backup host
command="rrsync -wo -no-del /path/to/carmia-backups",restrict ssh-ed25519 AAAA… carmia-backups
```

SSH ignores keys when the home folder is writable by group or others, so check that it's `755` or tighter.

## Put a night back

This replaces everything on the server with the backup.

```bash
cd ~/courseforge && night=~/backups/nightly/<date>
docker compose stop studio collab
docker compose exec -T db pg_restore -U courseforge -d courseforge --clean --if-exists --no-owner < $night/database.dump
for v in assets sources; do docker compose run --rm -T --no-deps --entrypoint sh studio -c "cd /data/$v && tar xzf -" < $night/$v.tgz; done
docker compose up -d
```

On a **new server**, put the old secrets back before that last line, or nobody's session, saved sign-in or authenticator app works. The database password stays the new server's own:

```bash
for k in SESSION_SECRET COLLAB_SECRET INTERNAL_SECRET RENDERER_SECRET; do
  v=$(sed -n "s/^$k=//p" $night/settings.env | tail -1)
  [ -n "$v" ] && sed -i "/^$k=/d" .env && printf '%s=%s\n' "$k" "$v" >> .env
done
```
