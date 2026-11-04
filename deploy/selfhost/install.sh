#!/usr/bin/env bash
# Install or upgrade CourseForge with Docker.
#
#   curl -fsSL https://raw.githubusercontent.com/32bitcolor/courseforge/main/deploy/selfhost/install.sh | bash -s -- --domain courses.example.com
#
# Options:
#   --domain NAME    Serve https://NAME with an automatic certificate (ports 80 and 443 must reach this machine,
#                    and NAME's DNS must point here).
#   --url URL        Serve on a plain address instead, e.g. http://192.168.1.20 or http://courses.lan:8080
#                    (the default is http://<this machine's IP>). Use this behind your own HTTPS proxy too:
#                    pass the public https URL and --port for the local port.
#   --port N         Local HTTP port when not using --domain (default 80).
#   --dir PATH       Where to keep CourseForge's settings (default /opt/courseforge).
#   --version TAG    Image version (default latest).
#   --source PATH    Build the images from a CourseForge checkout instead of downloading them.
#
# Run it again to upgrade: settings and data are kept.
set -euo pipefail

DOMAIN="" URL="" PORT="80" DIR="/opt/courseforge" VERSION="latest" SOURCE=""
BASE_URL="${CF_BASE_URL:-https://raw.githubusercontent.com/32bitcolor/courseforge/main/deploy/selfhost}"
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --url) URL="${2%/}"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --dir) DIR="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --source) SOURCE="$(cd "$2" && pwd)"; shift 2 ;;
    -h|--help) sed -n '2,20p' "$0" 2>/dev/null || true; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# --- Requirements ---------------------------------------------------------
command -v docker >/dev/null 2>&1 || die "Docker isn't installed. Install it first: https://docs.docker.com/engine/install/ (or: curl -fsSL https://get.docker.com | sh)"
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 isn't available ('docker compose'). Update Docker, or install the compose plugin."
docker info >/dev/null 2>&1 || die "Can't talk to Docker. Run this as root, or as a user in the 'docker' group."
command -v openssl >/dev/null 2>&1 || die "openssl is needed to generate secrets."
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo 2>/dev/null || echo 0)
[ "$MEM_MB" -gt 0 ] && [ "$MEM_MB" -lt 3500 ] && echo "Note: CourseForge needs about 4 GB of memory; this machine has ${MEM_MB} MB."

mkdir -p "$DIR"
cd "$DIR"

# --- Files ----------------------------------------------------------------
fetch() {
  if [ -n "$SOURCE" ]; then cp "$SOURCE/deploy/selfhost/$1" "$1"
  else curl -fsSL "$BASE_URL/$1" -o "$1.new" && mv "$1.new" "$1"; fi
}
say "Getting CourseForge's configuration…"
fetch compose.yml
fetch Caddyfile
[ -n "$SOURCE" ] && fetch compose.build.yml

# --- Settings (kept on upgrade) -------------------------------------------
secret() { openssl rand -hex 32; }
if [ -f .env ]; then
  say "Upgrading the existing installation in $DIR (settings kept)."
  set -a; . ./.env; set +a
else
  if [ -n "$DOMAIN" ]; then
    PUBLIC_URL="https://$DOMAIN"; CF_SITE="$DOMAIN"
  else
    # A port in --url is the local port too, unless --port says otherwise.
    if [ -n "$URL" ] && [ "$PORT" = 80 ] && [[ "$URL" =~ ^http://[^/]+:([0-9]+)$ ]]; then PORT="${BASH_REMATCH[1]}"; fi
    if [ -z "$URL" ]; then
      IP=$(hostname -I 2>/dev/null | awk '{print $1}'); IP=${IP:-localhost}
      URL="http://$IP$([ "$PORT" = 80 ] || echo ":$PORT")"
    fi
    PUBLIC_URL="$URL"; CF_SITE=":80"
  fi
  case "$PUBLIC_URL" in https://*) WS="wss://${PUBLIC_URL#https://}" ;; *) WS="ws://${PUBLIC_URL#http://}" ;; esac
  umask 077
  cat > .env <<EOF
# CourseForge settings. Keep this file private: it holds the secrets for this installation.
PUBLIC_URL=$PUBLIC_URL
COLLAB_PUBLIC_URL=$WS/collab
CF_SITE=$CF_SITE
CF_HTTP_PORT=$PORT
CF_HTTPS_PORT=443
CF_VERSION=$VERSION
POSTGRES_PASSWORD=$(secret)
SESSION_SECRET=$(secret)
COLLAB_SECRET=$(secret)
INTERNAL_SECRET=$(secret)
SETUP_TOKEN=$(secret)
EOF
  set -a; . ./.env; set +a
fi
[ "$VERSION" != "latest" ] && sed -i "s/^CF_VERSION=.*/CF_VERSION=$VERSION/" .env

COMPOSE=(docker compose)
if [ -n "$SOURCE" ]; then
  COMPOSE=(docker compose -f compose.yml -f compose.build.yml)
  export CF_SOURCE="$SOURCE" GIT_SHA="$(git -C "$SOURCE" rev-parse --short HEAD 2>/dev/null || echo source)"
  say "Building the images from $SOURCE (this takes a few minutes the first time)…"
  "${COMPOSE[@]}" build
else
  say "Downloading the images…"
  "${COMPOSE[@]}" pull
fi

say "Starting CourseForge…"
"${COMPOSE[@]}" up -d --remove-orphans

# --- Wait until it answers ------------------------------------------------
for _ in $(seq 1 90); do
  if "${COMPOSE[@]}" exec -T studio wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then READY=1; break; fi
  sleep 2
done
[ "${READY:-}" = 1 ] || die "CourseForge didn't come up in 3 minutes. See: cd $DIR && ${COMPOSE[*]} logs studio"

echo
say "CourseForge is running at $PUBLIC_URL"
if "${COMPOSE[@]}" exec -T db psql -U courseforge -tAc 'select 1 from "User" limit 1' 2>/dev/null | grep -q 1; then
  echo "Sign in as before."
else
  echo "Create the owner account (only works once):"
  echo "  $PUBLIC_URL/setup?token=$SETUP_TOKEN"
fi
echo
echo "Settings: $DIR/.env   Upgrade: run this installer again   Logs: cd $DIR && ${COMPOSE[*]} logs -f"
