#!/usr/bin/env bash
# Promote a commit (default: origin/main) to production. Run from a dev machine.
#   deploy/promote.sh [<commit>]
set -euo pipefail
cd "$(dirname "$0")/.."
REF="${1:-origin/main}"
git fetch -q origin
SHA=$(git rev-parse "$REF")
echo "Promoting $(git log -1 --format='%h %s' "$SHA") to prod"
git push origin "$SHA:refs/heads/prod"
ssh ladmin@10.0.1.39 'CF_BRANCH=prod ~/courseforge/deploy/update.sh'
curl -fsS https://courseforge.lanternbay.net/version.json || true
