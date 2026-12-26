#!/usr/bin/env bash
# Backs up the hosted Carmia install: the database, uploads, source files and settings, once a night (carmia-backup.timer).
# (Self-hosted servers use `carmia backup`, installed by deploy/selfhost/install.sh.)
#
# Each night is a folder, ~/backups/nightly/<date>/, with database.dump, assets.tgz, sources.tgz and
# settings.env (the server's .env: without its SESSION_SECRET, saved sign-in secrets can't be read back). It only gets its
# name once every part is there and readable. The newest BACKUP_KEEP are kept. The result goes to STATUS, to the
# install's audit log, and (when something failed) to its owners.
#
# Settings, from /etc/carmia-backup.env (all optional but the secret):
#   BACKUP_REPORT_SECRET        the install's own (its .env), so it can be told how the night went
#   CARMIA_DIR, CARMIA_URL      the checkout (~/courseforge) and its address on this host (http://127.0.0.1)
#   BACKUP_KEEP, BACKUP_MIN_FREE_GB   7 nights; skip below 2 GB free
#   NAS_TARGET, NAS_PORT, NAS_KEY     copy ~/backups to user@host over SSH (docs/hosting/backups.md)
set -uo pipefail
umask 077

DIR=${CARMIA_DIR:-$HOME/courseforge}
URL=${CARMIA_URL:-http://127.0.0.1}
KEEP=${BACKUP_KEEP:-7}
MIN_FREE=${BACKUP_MIN_FREE_GB:-2}
ROOT=$HOME/backups/nightly
name=$(date +%Y-%m-%d-%H%M)
work=$ROOT/.partial-$name
results=()

note() { results+=("$1"); echo "$1"; }
size() { du -sh "$1" | cut -f1; }
dc() { docker compose --project-directory "$DIR" -f "$DIR/docker-compose.yml" "$@"; }

backup() {
  local free vol
  free=$(df -Pk "$HOME" | awk 'NR==2 {print int($4/1048576)}')
  if [ "$free" -lt "$MIN_FREE" ]; then note "backup: SKIPPED, $free GB free (needs $MIN_FREE)"; return 1; fi
  mkdir -p "$work" || { note "backup: FAILED, can't write to $ROOT"; return 1; }
  dc exec -T db pg_dump -U courseforge -Fc courseforge </dev/null >"$work/database.dump" 2>"$work/error" &&
    dc exec -T db pg_restore --list <"$work/database.dump" >/dev/null 2>>"$work/error" ||
    { note "database: FAILED $(tail -c 300 "$work/error" | tr '\n' ' ')"; return 1; }
  for vol in assets sources; do
    dc exec -T studio tar czf - -C "/data/$vol" . </dev/null >"$work/$vol.tgz" 2>"$work/error" && gzip -t "$work/$vol.tgz" 2>>"$work/error" ||
      { note "$vol: FAILED $(tail -c 300 "$work/error" | tr '\n' ' ')"; return 1; }
  done
  { cp "$DIR/.env" "$work/settings.env" && chmod 600 "$work/settings.env" && grep -q '^SESSION_SECRET=.' "$work/settings.env"; } 2>"$work/error" ||
    { note "settings: FAILED, no SESSION_SECRET in $DIR/.env $(tail -c 300 "$work/error" | tr '\n' ' ')"; return 1; }
  rm -f "$work/error"
  mv "$work" "$ROOT/$name" || { note "backup: FAILED, can't name $name"; return 1; }
  note "backup: ok (database $(size "$ROOT/$name/database.dump"), uploads $(size "$ROOT/$name/assets.tgz"), source files $(size "$ROOT/$name/sources.tgz"), settings)"
  ls -1d "$ROOT"/????-??-??-???? | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do rm -rf "$old"; done
}

copy_off() {
  [ -n "${NAS_TARGET:-}" ] || return 0
  local out
  if out=$(rsync -a --chmod=D700,F600 --exclude='.partial-*' -e "ssh -i ${NAS_KEY:-$HOME/.ssh/nas_backup} -p ${NAS_PORT:-22} -o BatchMode=yes -o ConnectTimeout=20" "$HOME/backups/" "$NAS_TARGET:" 2>&1); then
    note "copy off this server: ok"
  else
    note "copy off this server: FAILED $(tail -c 300 <<<"$out" | tr '\n' ' ')"
  fi
}

mkdir -p "$ROOT"
rm -rf "$ROOT"/.partial-*
backup
copy_off
{ date -Is; printf '%s\n' "${results[@]}"; } >"$ROOT/STATUS"

if [ -n "${BACKUP_REPORT_SECRET:-}" ]; then
  body=$(python3 -c 'import json,sys; print(json.dumps({"results": sys.argv[1:]}))' "${results[@]}")
  # The header goes in on stdin: arguments show in the process list.
  curl -fsS -m 30 -H 'content-type: application/json' -H @- --data-raw "$body" "$URL/api/internal/backups" <<<"authorization: Bearer $BACKUP_REPORT_SECRET" >/dev/null || echo "Couldn't report to $URL"
fi
! grep -qE 'FAILED|SKIPPED' <<<"${results[*]}"
