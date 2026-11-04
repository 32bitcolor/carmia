#!/usr/bin/env bash
# Promote a commit (default: main) to production. Run from a dev machine.
#   deploy/promote.sh [<commit>]
set -euo pipefail
cd "$(dirname "$0")/.."
REF="${1:-main}"
SHA=$(git rev-parse "$REF^{commit}")   # a tag resolves to its commit
echo "Promoting $(git log -1 --format='%h %s' "$SHA") to prod"
git push origin "$SHA:refs/heads/prod"      # record what prod runs
git push prod "$SHA:refs/heads/prod"        # deploy it
curl -fsS https://courseforge.lanternbay.net/api/health && echo
