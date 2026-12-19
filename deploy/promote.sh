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
# The studio restarts after the build, so the edge answers 502 for a few seconds: wait (up to 2 minutes)
# until it's healthy and running this commit, rather than reporting the first try.
WANT="${SHA:0:7}"
HOST="${PROD_HOST:-web.carmia.io}"
for _ in $(seq 1 40); do
  HEALTH=$(curl -fsS --max-time 5 "https://$HOST/api/health" 2>/dev/null || true)
  if [[ "$HEALTH" == *'"ok":true'* && "$HEALTH" == *"\"sha\":\"$WANT\""* ]]; then echo "$HEALTH"; exit 0; fi
  sleep 3
done
echo "prod isn't healthy on $WANT after 2 minutes; last answer: ${HEALTH:-none}" >&2
exit 1
