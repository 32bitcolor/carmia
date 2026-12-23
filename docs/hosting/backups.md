<!-- Hosting docs: for whoever runs the hosted server, not the in-app help center. Self-hosters: docs/help/self-hosting.md. -->

# Nightly backups (hosted server)

Every night at 3 (server time) a systemd timer runs `deploy/backup/nightly.sh`. It saves the **database** (every organization), **uploads** (pictures, videos, fonts, captured screens) and **source files** to `~/backups/nightly/<date>/`, checks that each part can be read back, and keeps the newest 7 nights. A night the server was off is made up at the next start.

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
