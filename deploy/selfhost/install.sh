#!/usr/bin/env bash
# Install or upgrade Carmia, self-hosted with Docker.
#
#   curl -fsSL https://raw.githubusercontent.com/32bitcolor/carmia/main/deploy/selfhost/install.sh | sudo bash
#
# Run without options in a terminal and it asks a few questions. For scripted installs, pass options:
#
#   --domain NAME    Serve https://NAME with an automatic certificate (NAME's DNS must point here, and
#                    ports 80 and 443 must reach this machine).
#   --url URL        Serve at a plain address instead, e.g. http://192.168.1.20 or http://courses.lan:8080
#                    (default: http://<this machine's address>). Behind your own HTTPS proxy, pass the public
#                    https URL and --port for the local port.
#   --port N         Local HTTP port when not using --domain (default 80).
#   --dir PATH       Where Carmia keeps its settings and backups (default /opt/courseforge).
#   --version TAG    A specific release, such as 2.12.3 (default latest). It stays on that one until the next upgrade.
#   --source PATH    Build the images from a Carmia checkout instead of downloading them.
#   --backups        Back up every night at 02:30 (keeps 7). --no-backups to skip. Default: ask; yes when unattended.
#   --yes, -y        Don't ask anything: use the options given and the defaults, and install Docker if needed.
#
# Run it again to upgrade: settings and data are kept. Afterwards, `carmia help` lists the everyday commands.
set -euo pipefail

# Everything runs inside main(), called on the last line: piped into bash, the whole script is read before any of it
# runs, so a command that reads standard input can't swallow the rest, and a cut-off download runs nothing.
main() {
  # Read .env the way Docker Compose does (NAME=value, the value taken literally; matching outer quotes removed),
  # never by running it as a script: a value like  MAIL_FROM=Carmia <carmia@example.com>  is valid there.
  # These win over the file when Compose reads it, so this runs again after .env changes.
  LOADED=()
  load_env() {
    local line key val
    unset "${LOADED[@]}"; LOADED=()
    while IFS= read -r line || [ -n "$line" ]; do
      case "$line" in ''|'#'*) continue ;; esac
      key=${line%%=*}; val=${line#*=}
      [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
      if [[ "$val" =~ ^\"(.*)\"$ || "$val" =~ ^\'(.*)\'$ ]]; then val=${BASH_REMATCH[1]}; fi
      export "$key=$val"; LOADED+=("$key")
    done < "$1"
  }


DOMAIN="" URL="" PORT="" DIR="/opt/courseforge" VERSION="latest" SOURCE="" BACKUPS="" YES=""
BASE_URL="${CF_BASE_URL:-https://raw.githubusercontent.com/32bitcolor/carmia/main/deploy/selfhost}"
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2,,}"; shift 2 ;;
    --url) URL="${2%/}"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --dir) DIR="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --source) SOURCE="$(cd "$2" && pwd)"; shift 2 ;;
    --backups) BACKUPS=yes; shift ;;
    --no-backups) BACKUPS=no; shift ;;
    -y|--yes) YES=1; shift ;;
    -h|--help) sed -n '2,22p' "$0" 2>/dev/null || echo "See https://github.com/32bitcolor/carmia/blob/main/docs/help/self-hosting.md"; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done

# --- Output ----------------------------------------------------------------
if [ -t 1 ]; then B=$'\033[1m' D=$'\033[2m' G=$'\033[32m' Y=$'\033[33m' R=$'\033[31m' T=$'\033[36m' N=$'\033[0m'; else B="" D="" G="" Y="" R="" T="" N=""; fi
STEP=0 STEPS=6
step() { STEP=$((STEP + 1)); printf '\n%s[%d/%d] %s%s\n' "$B" "$STEP" "$STEPS" "$*" "$N"; }
ok() { printf '  %s✓%s %s\n' "$G" "$N" "$*"; }
warn() { printf '  %s!%s %s\n' "$Y" "$N" "$*"; }
info() { printf '  %s%s%s\n' "$D" "$*" "$N"; }
die() { printf '\n%s✗ %s%s\n' "$R" "$1" "$N" >&2; [ -n "${2:-}" ] && printf '  %s\n' "$2" >&2; exit 1; }

# Questions come from the terminal even when this script arrives through a pipe (curl … | bash).
ASK=""
if [ -z "$YES" ] && { [ -t 0 ] || { [ -r /dev/tty ] && (: < /dev/tty) 2>/dev/null; }; }; then ASK=1; fi
ask() { # ask VAR "Question" default
  local answer=""
  printf '  %s?%s %s %s[%s]%s ' "$T" "$N" "$2" "$D" "$3" "$N"
  read -r answer < /dev/tty || true
  printf -v "$1" '%s' "${answer:-$3}"
}
yes_no() { # yes_no "Question" Y|N → 0 for yes
  local a; ask a "$1" "$([ "$2" = Y ] && echo Y/n || echo y/N)"
  case "${a,,}" in y|yes) return 0 ;; n|no) return 1 ;; *) [ "$2" = Y ] ;; esac
}

VERSION="${VERSION#v}"
# Each release runs with the settings files it shipped with: newer ones may not suit its images.
RAW="https://raw.githubusercontent.com/32bitcolor/carmia"
CONFIG_URL="$BASE_URL"
if [ -z "${CF_BASE_URL:-}" ] && [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then CONFIG_URL="$RAW/v$VERSION/deploy/selfhost"; fi
# "latest" is whatever its images were built from, and the studio's image says which commit that is. The main branch
# can be ahead of it: between releases, and while a new one is still being published.
latest_config() {
  local image="${CF_IMAGE_PREFIX:-ghcr.io/32bitcolor/carmia}-studio:latest" commit
  info "Finding the latest release…"
  docker pull --quiet "$image" >"$LOGS/pull.log" 2>&1 || die "Couldn't download Carmia." "See $LOGS/pull.log. Check this machine's internet connection, then run this again."
  commit=$(docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$image" 2>/dev/null | sed -n 's/^GIT_SHA=//p')
  # Images someone built themselves may not name a commit of this repository: they get the newest files.
  if [[ "$commit" =~ ^[0-9a-f]{40}$ ]] && curl -fsSL -o /dev/null "$RAW/$commit/deploy/selfhost/compose.yml" 2>/dev/null; then CONFIG_URL="$RAW/$commit/deploy/selfhost"; fi
}

printf '%sCarmia%s · open-source course authoring\n' "$B" "$N"
UPGRADE=""; [ -f "$DIR/.env" ] && UPGRADE=1
# An installation built from source keeps building from there.
if [ -n "$UPGRADE" ] && [ -z "$SOURCE" ]; then SOURCE=$(sed -n 's/^CF_SOURCE=//p' "$DIR/.env" | tail -1); [ -d "$SOURCE" ] || SOURCE=""; fi

# --- 1. This machine ---------------------------------------------------------
step "Checking this machine"
[ "$(uname -s)" = Linux ] || die "Carmia's installer runs on Linux." "On macOS or Windows, run it inside a Linux virtual machine."
if [ "$(id -u)" != 0 ]; then
  die "Run the installer as root." "Add sudo: curl -fsSL https://raw.githubusercontent.com/32bitcolor/carmia/main/deploy/selfhost/install.sh | sudo bash"
fi
ARCH=$(uname -m)
case "$ARCH" in
  x86_64|amd64) ok "Processor: $ARCH" ;;
  aarch64|arm64)
    if [ -z "$SOURCE" ]; then
      die "Carmia's published images are for x86-64 (Intel and AMD) processors; this one is $ARCH." \
        "Build them here instead: git clone https://github.com/32bitcolor/carmia && sudo bash carmia/deploy/selfhost/install.sh --source carmia"
    fi
    ok "Processor: $ARCH (building from source)" ;;
  *) die "Unsupported processor: $ARCH." "Carmia runs on x86-64 (and ARM64 when built from source)." ;;
esac
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo 2>/dev/null || echo 0)
if [ "$MEM_MB" -ge 3500 ]; then ok "Memory: $(((MEM_MB + 512) / 1024)) GB"; else warn "Memory: ${MEM_MB} MB. Carmia needs about 4 GB (8 GB is comfortable for a team); it may be slow or stop."; fi
# Building the images here (--source) takes far more memory than running them.
if [ -n "${SOURCE:-}" ] && [ "$MEM_MB" -lt 7000 ]; then warn "Building from source needs about 8 GB of memory; with ${MEM_MB} MB the build may fail. The prebuilt images (leave out --source) need only 4 GB."; fi
mkdir -p "$DIR"
# Not in /tmp, where another account on this server could have put something under the same name.
LOGS="$DIR/logs"; mkdir -p "$LOGS"
FREE_GB=$(df -Pk "$DIR" | awk 'NR==2 {print int($4/1048576)}')
if [ "$FREE_GB" -ge 5 ]; then ok "Disk: $FREE_GB GB free in $DIR"; else warn "Disk: only $FREE_GB GB free in $DIR. Carmia needs about 5 GB, plus room for uploads and backups."; fi
command -v curl >/dev/null 2>&1 || die "curl is needed." "Install it with your package manager (apt install curl, dnf install curl)."
command -v openssl >/dev/null 2>&1 || die "openssl is needed to generate secrets." "Install it with your package manager (apt install openssl)."

# Docker: offered when it's missing.
if ! command -v docker >/dev/null 2>&1; then
  warn "Docker isn't installed."
  if [ -n "$YES" ] || { [ -n "$ASK" ] && yes_no "Install Docker now, with Docker's official script (get.docker.com)?" Y; }; then
    [ "$(id -u)" = 0 ] || die "Installing Docker needs root." "Run the installer with sudo."
    info "Installing Docker (a minute or two)…"
    curl -fsSL https://get.docker.com | sh >"$LOGS/docker-install.log" 2>&1 \
      || die "Docker didn't install." "See $LOGS/docker-install.log, or install it yourself: https://docs.docker.com/engine/install/"
    command -v systemctl >/dev/null 2>&1 && systemctl enable --now docker >/dev/null 2>&1 || true
    ok "Docker installed"
  else
    die "Docker is needed." "Install it (https://docs.docker.com/engine/install/ or: curl -fsSL https://get.docker.com | sh), then run this again."
  fi
fi
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 ('docker compose') isn't available." "Update Docker, or install the docker-compose-plugin package."
docker info >/dev/null 2>&1 || die "Can't talk to Docker." "Is it running? (systemctl start docker) Run the installer as root or as a member of the 'docker' group."
ok "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null) with Compose $(docker compose version --short 2>/dev/null)"

# --- 2. Where Carmia lives ---------------------------------------------------------
step "$([ -n "$UPGRADE" ] && echo "Your settings" || echo "Choosing Carmia's address")"
IP=$(hostname -I 2>/dev/null | awk '{print $1}'); IP=${IP:-127.0.0.1}
port_busy() { # port_busy N → 0 if something other than Carmia listens on it
  command -v ss >/dev/null 2>&1 || return 1
  ss -Hltn "sport = :$1" 2>/dev/null | grep . >/dev/null || return 1
  # Carmia's own edge (an upgrade) is fine.
  docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -E "^courseforge-edge" | grep ":$1->" >/dev/null && return 1
  return 0
}
if [ -n "$UPGRADE" ]; then
  load_env "$DIR/.env"
  ok "Upgrading the installation in $DIR (settings and data kept)"
  ok "Address: $PUBLIC_URL"
else
  if [ -z "$DOMAIN" ] && [ -z "$URL" ] && [ -n "$ASK" ]; then
    printf '\n  How will people reach Carmia?\n'
    printf '    %s1%s  A domain name, with HTTPS set up automatically %s(recommended on the internet)%s\n' "$B" "$N" "$D" "$N"
    printf '    %s2%s  This machine'"'"'s address, http://%s %s(a private network, or to try it out)%s\n' "$B" "$N" "$IP" "$D" "$N"
    printf '    %s3%s  Behind my own HTTPS proxy or tunnel\n' "$B" "$N"
    ask CHOICE "Choose 1, 2 or 3" 1
    case "$CHOICE" in
      1) ask DOMAIN "Domain name (its DNS must point to this machine), e.g. courses.example.com" ""
         DOMAIN="${DOMAIN,,}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN%%/*}"
         [ -n "$DOMAIN" ] || die "A domain name is needed for option 1." ;;
      3) ask URL "The public address people will use, e.g. https://courses.example.com" ""
         URL="${URL%/}"; [ -n "$URL" ] || die "The public address is needed for option 3."
         ask PORT "The local port your proxy will forward to" 8080 ;;
      *) ask PORT "Port" 80 ;;
    esac
  fi
  PORT=${PORT:-80}
  if [ -n "$DOMAIN" ]; then
    [[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "\"$DOMAIN\" isn't a domain name." "Give just the name, like courses.example.com."
    PUBLIC_URL="https://$DOMAIN"; CF_SITE="$DOMAIN"; PORT=80
  else
    # A port in --url is the local port too, unless --port says otherwise.
    if [ -n "$URL" ] && [ "$PORT" = 80 ] && [[ "$URL" =~ ^http://[^/]+:([0-9]+)$ ]]; then PORT="${BASH_REMATCH[1]}"; fi
    [[ "$PORT" =~ ^[0-9]+$ ]] && [ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || die "\"$PORT\" isn't a port number."
    [ -n "$URL" ] || URL="http://$IP$([ "$PORT" = 80 ] || echo ":$PORT")"
    [[ "$URL" =~ ^https?://[^/]+$ ]] || die "\"$URL\" isn't an address like http://192.168.1.20 or https://courses.example.com."
    PUBLIC_URL="$URL"; CF_SITE=":80"
  fi
  ok "Address: $PUBLIC_URL"
fi

# Ports and DNS, so problems show up now rather than as a silent certificate failure later.
if [ "${CF_SITE:-:80}" = ":80" ]; then
  if port_busy "${CF_HTTP_PORT:-$PORT}"; then die "Port ${CF_HTTP_PORT:-$PORT} is already in use on this machine." "Stop what's using it (ss -ltnp 'sport = :${CF_HTTP_PORT:-$PORT}'), or choose another port."; fi
  ok "Port ${CF_HTTP_PORT:-$PORT} is available"
else
  for p in 80 443; do port_busy "$p" && die "Port $p is already in use on this machine." "Automatic HTTPS needs ports 80 and 443. Stop what's using it (ss -ltnp 'sport = :$p') and run this again."; done
  ok "Ports 80 and 443 are free"
  RESOLVED=$(getent ahosts "$CF_SITE" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')
  if [ -z "$RESOLVED" ]; then
    warn "$CF_SITE doesn't resolve yet. Point its DNS (an A record) at this machine; HTTPS starts working once it does."
  else
    PUBLIC_IP=$(curl -fsS -m 5 https://checkip.amazonaws.com 2>/dev/null | tr -d '[:space:]' || true)
    if [ -n "$PUBLIC_IP" ] && [[ " $RESOLVED " != *" $PUBLIC_IP "* ]] && ! hostname -I 2>/dev/null | tr ' ' '\n' | grep -xF "${RESOLVED%% *}" >/dev/null; then
      warn "$CF_SITE points to ${RESOLVED% }, but this machine's public address is $PUBLIC_IP."
      info "If that's not a proxy or load balancer of yours, fix the DNS record: the certificate can't be issued until it points here."
    else
      ok "$CF_SITE points here (${RESOLVED% })"
    fi
  fi
fi

# --- 3. Configuration ------------------------------------------------------------
step "Writing the configuration"
cd "$DIR"
fetch() {
  if [ -n "$SOURCE" ]; then cp "$SOURCE/deploy/selfhost/$1" "$1"
  else curl -fsSL "${2:-$CONFIG_URL}/$1" -o "$1.new" || die "Couldn't download $1." "Check this machine's internet connection, and the version if you gave one, then run this again."; mv "$1.new" "$1"; fi
}
if [ -z "$SOURCE" ] && [ -z "${CF_BASE_URL:-}" ] && [ "$VERSION" = latest ]; then latest_config; fi
fetch compose.yml
fetch Caddyfile
fetch carmia "$BASE_URL"
[ -n "$SOURCE" ] && fetch compose.build.yml
chmod 755 carmia
ln -sf "$DIR/carmia" /usr/local/bin/carmia 2>/dev/null && ok "Installed the carmia command" || warn "Couldn't add carmia to /usr/local/bin; run it as $DIR/carmia"

secret() { openssl rand -hex 32; }
if [ -z "$UPGRADE" ]; then
  case "$PUBLIC_URL" in https://*) WS="wss://${PUBLIC_URL#https://}" ;; *) WS="ws://${PUBLIC_URL#http://}" ;; esac
  umask 077
  cat > .env <<EOF
# Carmia settings. Keep this file private: it holds the secrets for this installation.
# After changing anything here, run: carmia restart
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
RENDERER_SECRET=$(secret)
SETUP_TOKEN=$(secret)

# Optional: email (invites, password resets, notifications). Examples:
#   SMTP_URL=smtps://user:password@smtp.example.com:465     MAIL_FROM=Carmia <carmia@example.com>
SMTP_URL=
MAIL_FROM=
EOF
  umask 022
  load_env ./.env
  ok "Generated secrets in $DIR/.env (readable only by root)"
else
  # Installations from before the renderer had its own secret get one.
  if ! grep -q '^RENDERER_SECRET=.' .env; then
    sed -i '/^RENDERER_SECRET=/d' .env
    [ -z "$(tail -c1 .env)" ] || echo >> .env
    printf 'RENDERER_SECRET=%s\n' "$(secret)" >> .env
    load_env ./.env
  fi
  ok "Kept $DIR/.env"
fi
# The version asked for, or the latest: an upgrade moves an installation that was kept on one release, too.
if [ "${CF_VERSION:-latest}" != "$VERSION" ]; then
  if [ -n "$UPGRADE" ]; then info "This installation was on ${CF_VERSION:-latest}; from now on: $VERSION"; fi
  if grep -q '^CF_VERSION=' .env; then sed -i "s/^CF_VERSION=.*/CF_VERSION=$VERSION/" .env
  else [ -z "$(tail -c1 .env)" ] || echo >> .env; echo "CF_VERSION=$VERSION" >> .env; fi
fi
load_env ./.env

COMPOSE=(docker compose)
if [ -n "$SOURCE" ]; then
  COMPOSE=(docker compose -f compose.yml -f compose.build.yml)
  grep -q '^CF_SOURCE=' .env && sed -i "s|^CF_SOURCE=.*|CF_SOURCE=$SOURCE|" .env || echo "CF_SOURCE=$SOURCE" >> .env
  GIT_SHA="$(git -C "$SOURCE" rev-parse --short HEAD 2>/dev/null || echo source)"
  export CF_SOURCE="$SOURCE" GIT_SHA
fi

# --- 4. Images ------------------------------------------------------------------
if [ -n "$SOURCE" ]; then
  step "Building Carmia from $SOURCE (10 minutes or so the first time)"
  "${COMPOSE[@]}" build >"$LOGS/build.log" 2>&1 || die "The build failed." "See $LOGS/build.log"
  ok "Built"
else
  step "Downloading Carmia ($( [ "${CF_VERSION:-latest}" = latest ] && echo "latest release" || echo "version $CF_VERSION"))"
  "${COMPOSE[@]}" pull --quiet >"$LOGS/pull.log" 2>&1 || die "Couldn't download the images." "See $LOGS/pull.log. Check the internet connection, or the version (--version)."
  ok "Downloaded"
fi

# --- 5. Start -------------------------------------------------------------------
step "Starting Carmia"
"${COMPOSE[@]}" up -d --remove-orphans >"$LOGS/up.log" 2>&1 || die "Carmia didn't start." "See $LOGS/up.log, and: carmia logs"
printf '  Waiting for it to answer'
for _ in $(seq 1 120); do
  if "${COMPOSE[@]}" exec -T studio wget -qO- http://127.0.0.1:3000/api/health </dev/null >/dev/null 2>&1; then READY=1; break; fi
  printf '.'; sleep 2
done
echo
[ "${READY:-}" = 1 ] || die "Carmia didn't come up in 4 minutes." "See what happened: carmia logs studio   (and: carmia doctor)"
ok "Carmia is running ($("${COMPOSE[@]}" exec -T studio wget -qO- http://127.0.0.1:3000/api/health </dev/null 2>/dev/null | sed -n 's/.*"sha":"\([0-9a-f]\{7\}\)[^"]*".*/version \1/p'))"
if [ "$CF_SITE" != ":80" ]; then
  printf '  Getting the HTTPS certificate'
  for _ in $(seq 1 30); do curl -fsS -m 5 "https://$CF_SITE/api/health" >/dev/null 2>&1 && { CERT=1; break; }; printf '.'; sleep 3; done
  echo
  if [ "${CERT:-}" = 1 ]; then ok "HTTPS works: $PUBLIC_URL"; else warn "HTTPS isn't answering yet. It starts once $CF_SITE points here and ports 80 and 443 are reachable. Check with: carmia doctor"; fi
fi

# --- 6. Backups -----------------------------------------------------------------
step "Backups"
if [ -z "$BACKUPS" ]; then
  if [ -f /etc/cron.d/carmia ]; then BACKUPS=keep
  elif [ -n "$UPGRADE" ]; then BACKUPS=off  # an upgrade keeps an earlier "no"; --backups turns them on
  elif [ -n "$ASK" ]; then yes_no "Back up Carmia every night at 02:30 to $DIR/backups (keeping the last 7)?" Y && BACKUPS=yes || BACKUPS=no
  else BACKUPS=yes; fi  # unattended (--yes, or no terminal): the default, nightly backups
fi
case "$BACKUPS" in
  yes) printf '# Carmia: nightly backup (carmia backup). Remove this file to stop.\n30 2 * * * root %s/carmia backup --keep 7 >>%s/backups/backup.log 2>&1\n' "$DIR" "$DIR" > /etc/cron.d/carmia
       mkdir -p "$DIR/backups"; chmod 700 "$DIR/backups"; ok "Nightly backups at 02:30 to $DIR/backups (the last 7 kept)" ;;
  keep) ok "Nightly backups stay on ($DIR/backups)" ;;
  *) rm -f /etc/cron.d/carmia; info "No automatic backups. Back up any time with: carmia backup  (nightly: carmia upgrade --backups)" ;;
esac

# --- Done -----------------------------------------------------------------------
echo
printf '%s✓ Carmia is ready at %s%s\n\n' "$G$B" "$PUBLIC_URL" "$N"
if "${COMPOSE[@]}" exec -T db psql -U courseforge -tAc 'select 1 from "User" limit 1' </dev/null 2>/dev/null | grep 1 >/dev/null; then
  echo "  Sign in as before."
else
  printf '  %sNext:%s open this link to create your owner account and set up your organization:\n\n' "$B" "$N"
  printf '    %s%s/setup?token=%s%s\n\n' "$T" "$PUBLIC_URL" "$SETUP_TOKEN" "$N"
  info "The link works once. Lost it? Run: carmia setup-link"
fi
echo
echo "  Everyday commands (carmia help for all):"
echo "    carmia status      what's running, the version, disk and backups"
echo "    carmia upgrade     update to the latest release (settings and data kept)"
echo "    carmia backup      back up now          carmia logs    see what's happening"
echo "    carmia doctor      check DNS, HTTPS, email and disk if something's wrong"
echo "  Settings live in $DIR/.env: change one with  carmia set NAME VALUE"
}

main "$@"
