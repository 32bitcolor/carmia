#!/usr/bin/env bash
# Promote a commit (default: main) to production. Run from a dev machine.
#   deploy/promote.sh [<commit>]
#   deploy/promote.sh --unchecked "<why>" [<commit>]
# Only a commit whose CI and Browsers runs on main have passed goes out. --unchecked skips that, for a security fix that
# has to be live before it's public: run the same tests against the test server first.
set -euo pipefail
cd "$(dirname "$0")/.."
WHY=""
if [ "${1:-}" = --unchecked ]; then
  WHY="${2:-}"; [ -n "$WHY" ] || { echo "--unchecked needs a reason" >&2; exit 2; }
  shift 2
fi
REF="${1:-main}"
SHA=$(git rev-parse "$REF^{commit}")   # a tag resolves to its commit
if [ -n "$WHY" ]; then
  echo "Skipping GitHub's checks: $WHY"
else
  for workflow in CI Browsers; do
    RESULT=$(gh run list --repo "${GITHUB_REPO:-32bitcolor/carmia}" --branch main --commit "$SHA" --workflow "$workflow" --limit 1 --json status,conclusion --jq '.[0] | if . == null then "not run" elif .status != "completed" then .status else .conclusion end')
    [ "$RESULT" = success ] || { echo "Not promoting ${SHA:0:7}: $workflow on main is \"${RESULT:-unknown}\". Push it to main and wait for it to pass." >&2; exit 1; }
  done
fi
echo "Promoting $(git log -1 --format='%h %s' "$SHA") to prod"
git push prod "$SHA:refs/heads/prod"        # deploy it
# The studio restarts after the build, so the edge answers 502 for a few seconds: wait (up to 2 minutes)
# until it's healthy and running this commit, rather than reporting the first try.
WANT="${SHA:0:7}"
HOST="${PROD_HOST:-web.carmia.io}"
for _ in $(seq 1 40); do
  HEALTH=$(curl -fsS --max-time 5 "https://$HOST/api/health" 2>/dev/null || true)
  if [[ "$HEALTH" == *'"ok":true'* && "$HEALTH" == *"\"sha\":\"$WANT\""* ]]; then
    echo "$HEALTH"
    git push origin "$SHA:refs/heads/prod"      # record what prod runs: only now, as a security fix mustn't be public before it's live
    exit 0
  fi
  sleep 3
done
echo "prod isn't healthy on $WANT after 2 minutes; last answer: ${HEALTH:-none}" >&2
exit 1
