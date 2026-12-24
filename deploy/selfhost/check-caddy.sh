#!/usr/bin/env bash
# Checks deploy/selfhost/Caddyfile: the studio's internal API (/api/internal/) must not answer from the internet, under
# any host name or spelling, and everything else still reaches the studio. Needs Docker or Podman; no Carmia running.
set -uo pipefail
cd "$(dirname "$0")"
RUN=$(command -v docker || command -v podman) || { echo "needs docker or podman"; exit 1; }
NAME="carmia-check-caddy-$$"; PORT="${PORT:-18931}"; TMP=$(mktemp -d); FAIL=0
trap '"$RUN" rm -f "$NAME" >/dev/null 2>&1; rm -rf "$TMP"' EXIT
# The real file, and stand-ins for the services behind it (they answer with the path they were asked for).
{ cat Caddyfile; printf '\nhttp://:3000, http://:3200 {\n\trespond "studio {uri}" 200\n}\n'; } > "$TMP/Caddyfile"
chmod -R a+rX "$TMP"
"$RUN" run -d --name "$NAME" --security-opt label=disable -e CF_SITE=:80 -p "127.0.0.1:$PORT:80" --add-host studio:127.0.0.1 --add-host collab:127.0.0.1 --add-host player:127.0.0.1 \
  -v "$TMP/Caddyfile:/etc/caddy/Caddyfile:ro" docker.io/library/caddy:2-alpine >/dev/null || exit 1
for _ in $(seq 30); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.3; done
probe() { # expected status, host, path
  local got; got=$(curl -s -o /dev/null -w '%{http_code}' --path-as-is -H "Host: $2" "http://127.0.0.1:$PORT$3")
  if [ "$got" = "$1" ]; then echo "  ok   $1 $2 $3"; else echo "  FAIL $2 $3: $got, expected $1"; FAIL=1; fi
}
for host in carmia.example edge localhost; do
  for path in /api/internal /api/internal/orgs /api/internal/backups //api/internal/orgs /api//internal/orgs /x/../api/internal/orgs /%61pi/internal/orgs /api%2Finternal/orgs /api/./internal/orgs; do probe 404 "$host" "$path"; done
  for path in / /login /api/health /api/internals /collab; do probe 200 "$host" "$path"; done
done
[ "$FAIL" = 0 ] && echo "The internal API is closed." || { "$RUN" logs "$NAME" 2>&1 | tail -20; exit 1; }
