#!/usr/bin/env bash
# Checks deploy/edge.nginx.conf: the studio's internal API (/api/internal/) must not answer from the internet.
# Runs the real config in nginx (the image docker-compose.yml uses), with the studio replaced by a stub that
# answers 200 "studio", and probes it. Needs docker or podman. Exit 0 = all good.
set -euo pipefail
cd "$(dirname "$0")"
RUN=$(command -v docker || command -v podman)
IMAGE=$(sed -n "s/^ *image: \(nginx:.*\)$/\1/p" ../docker-compose.yml) # always the one the stack runs
PORT=${CHECK_EDGE_PORT:-18080}
work=$(mktemp -d)
trap 'rm -rf "$work"; $RUN rm -f carmia-edge-check >/dev/null 2>&1 || true' EXIT

# The stub studio: a second server in the same nginx, and the edge pointed at it.
sed -e 's|set $studio http://studio:3000;|set $studio http://127.0.0.1:3000;|' edge.nginx.conf > "$work/default.conf"
cat >> "$work/default.conf" <<'CONF'
server { listen 3000; location / { default_type text/plain; return 200 "studio"; } }
CONF
cp edge.asset-types.conf "$work/asset-types.conf"
cp edge.storyline-types.conf "$work/storyline-types.conf"
$RUN run -d --name carmia-edge-check -p "127.0.0.1:$PORT:80" -v "$work/default.conf:/etc/nginx/conf.d/default.conf:ro,Z" \
  -v "$work/asset-types.conf:/etc/nginx/carmia-asset-types.conf:ro,Z" -v "$work/storyline-types.conf:/etc/nginx/carmia-storyline-types.conf:ro,Z" "$IMAGE" >/dev/null
up=no
for _ in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && { up=yes; break; }; sleep 0.2; done
[ $up = yes ] || { echo "edge check: nginx didn't start with this config"; $RUN logs carmia-edge-check 2>&1 | tail -5; exit 1; }

fail=0
probe() { # expected-status host path [extra curl args...]
  local want=$1 host=$2 path=$3; shift 3
  local got; got=$(curl -s -o "$work/body" -w '%{http_code}' --path-as-is -H "Host: $host" "$@" "http://127.0.0.1:$PORT$path" || true)
  local body; body=$(cat "$work/body")
  local reached=no; [ "$body" = "studio" ] && reached=yes
  local ok=no
  if [ "$want" = 200 ] && [ "$got" = 200 ] && [ $reached = yes ]; then ok=yes; fi
  if [ "$want" = 404 ] && [ "$got" = 404 ] && [ $reached = no ]; then ok=yes; fi
  printf '%-4s %s %-22s %-34s %s\n' "$([ $ok = yes ] && echo ok || echo FAIL)" "$got" "$host" "$path" "$*"
  [ $ok = yes ] || fail=1
}
# From the internet (Cloudflare, public host name): refused at the edge.
probe 404 web.carmia.io /api/internal/orgs -H "CF-Ray: 1" -H "CF-Connecting-IP: 203.0.113.9"
probe 404 web.carmia.io /api/internal/orgs -X POST -H "CF-Ray: 1" -H "Authorization: Bearer x"
probe 404 web.carmia.io /api/internal/orgs
probe 404 web.carmia.io /api/internal/backups -X POST
probe 404 courseforge.lanternbay.net /api/internal/orgs
probe 404 web.carmia.io //api/internal/orgs
probe 404 web.carmia.io /api//internal/orgs
probe 404 web.carmia.io /api/%69nternal/orgs
probe 404 web.carmia.io /api/./internal/orgs
probe 404 web.carmia.io /x/../api/internal/orgs
# A local Host header doesn't help a request that came through Cloudflare.
probe 404 127.0.0.1 /api/internal/orgs -H "CF-Ray: 1"
probe 404 localhost /api/internal/orgs -H "CF-Connecting-IP: 203.0.113.9"
# The host agent on this server (http://127.0.0.1, no Cloudflare): allowed.
probe 200 127.0.0.1 /api/internal/backups -X POST
# Everything else is untouched.
probe 200 web.carmia.io /api/health -H "CF-Ray: 1"
probe 200 web.carmia.io /login -H "CF-Ray: 1"

[ $fail = 0 ] && echo "edge check: all good" || { echo "edge check: FAILED"; exit 1; }
