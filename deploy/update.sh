#!/usr/bin/env bash
# Pull the tracked branch and redeploy if it moved. Runs on the server.
#   CF_BRANCH=main  (dev, via courseforge-update.timer)   CF_BRANCH=prod  (prod, via deploy/promote.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
BRANCH="${CF_BRANCH:-main}"
git fetch -q origin "$BRANCH"
LOCAL=$(git rev-parse HEAD); REMOTE=$(git rev-parse "origin/$BRANCH")
if [[ "$LOCAL" == "$REMOTE" && "${1:-}" != "--force" ]]; then exit 0; fi
git checkout -q -B "$BRANCH" "origin/$BRANCH"
export GIT_SHA=$(git rev-parse --short HEAD)
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
echo "$(date -Is) deployed $BRANCH@$GIT_SHA"
