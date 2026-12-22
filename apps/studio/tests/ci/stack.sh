#!/usr/bin/env bash
# Starts the full stack the studio's end-to-end tests need, built as it ships (the standalone server the Docker
# image runs), against an empty database: migrations, the collab server, the PDF renderer, a stand-in mail server
# (tests/mock-notify.mjs), then the owner account the tests sign in as. Used by CI (.github/workflows/ci.yml);
# also runs locally against a throwaway database:
#   DATABASE_URL=postgresql://courseforge:courseforge@localhost:5433/courseforge_ci apps/studio/tests/ci/stack.sh
# Logs go to $CI_LOGS (default: a temp dir); servers keep running in the background (their pids in $CI_LOGS/pids).
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../../.." && pwd)
STUDIO="$ROOT/apps/studio"
export CI_LOGS=${CI_LOGS:-$(mktemp -d)}
mkdir -p "$CI_LOGS"
: "${DATABASE_URL:?set DATABASE_URL}"
export SESSION_SECRET=${SESSION_SECRET:-ci-session-secret-0123456789abcdef}
export COLLAB_SECRET=${COLLAB_SECRET:-ci-collab-secret-0123456789abcdef}
export INTERNAL_SECRET=${INTERNAL_SECRET:-ci-internal-secret-0123456789abcdef}
export PUBLIC_URL=http://localhost:3100 COLLAB_PUBLIC_URL=ws://localhost:3200 COLLAB_INTERNAL_URL=http://localhost:3200 RENDERER_URL=http://localhost:3300
export SMTP_URL=smtp://127.0.0.1:4625 MAIL_FROM="Carmia CI <ci@courseforge.test>"
# Review-request reminders come from the scheduler: tick every 5 s (as tests/review-requests.e2e.mjs expects).
export SCHEDULER_TICK_MS=5000
# Server recapture e2e: the stand-in sign-in app (/e2e/portal) on this local stack, which the renderer may reach.
export E2E_FIXTURES=1 CAPTURE_ALLOW_PRIVATE=1
export ASSET_DIR=${ASSET_DIR:-$CI_LOGS/assets} SOURCE_DIR=${SOURCE_DIR:-$CI_LOGS/sources}
export HELP_DIR="$ROOT/docs/help" PLAYER_EXPORT_DIR="$ROOT/apps/player/dist-export" NEXT_TELEMETRY_DISABLED=1
mkdir -p "$ASSET_DIR" "$SOURCE_DIR"

if [ "${SKIP_BUILD:-}" != 1 ]; then
  echo "::group::Build the player (web + export) and the studio"
  pnpm --filter @carmia/player build
  pnpm --filter @carmia/player build:export
  pnpm --filter @carmia/studio build # copies the player into public/demo
  # The standalone server serves these from its own folder (as the Docker image lays them out).
  rm -rf "$STUDIO/.next/standalone/apps/studio/.next/static" "$STUDIO/.next/standalone/apps/studio/public"
  cp -r "$STUDIO/.next/static" "$STUDIO/.next/standalone/apps/studio/.next/static"
  cp -r "$STUDIO/public" "$STUDIO/.next/standalone/apps/studio/public"
  echo "::endgroup::"
fi

(cd "$STUDIO" && npx prisma migrate deploy)

: > "$CI_LOGS/pids"
start() { # name, port, dir, command…
  local name=$1 port=$2 dir=$3; shift 3
  (cd "$dir" && exec "$@") > "$CI_LOGS/$name.log" 2>&1 &
  echo $! >> "$CI_LOGS/pids"
  for _ in $(seq 1 60); do
    if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then echo "$name listening on :$port"; return; fi
    sleep 1
  done
  echo "$name didn't start on :$port"; tail -40 "$CI_LOGS/$name.log"; exit 1
}
start collab 3200 "$ROOT/apps/collab" node src/server.ts
# Server recapture: the extension's serializer and page patches, built for the renderer to inject.
node "$ROOT/apps/capture-extension/build.mjs" --server > /dev/null
start renderer 3300 "$ROOT/apps/renderer" node server.mjs
start mock-notify 4626 "$STUDIO" node tests/mock-notify.mjs
PORT=3100 HOSTNAME=127.0.0.1 NODE_ENV=production start studio 3100 "$STUDIO/.next/standalone/apps/studio" node server.js
curl -fsS --retry 10 --retry-connrefused --retry-delay 1 http://localhost:3100/api/health; echo

node "$STUDIO/tests/ci/setup-owner.mjs"
echo "Stack ready. Logs: $CI_LOGS"
