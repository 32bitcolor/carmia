#!/usr/bin/env bash
# One-time: make a server deployable by `git push`. Run from a dev machine.
#   deploy/setup-remote.sh <ssh-host> <branch> <git-remote-name>
#   e.g. deploy/setup-remote.sh ladmin@10.0.1.38 main dev
set -euo pipefail
HOST="$1" BRANCH="$2" NAME="$3"
cd "$(dirname "$0")/.."
ssh "$HOST" "git init -q --bare ~/courseforge.git && echo $BRANCH > ~/.courseforge-branch"
scp -q deploy/post-receive "$HOST:courseforge.git/hooks/post-receive"
ssh "$HOST" "chmod +x ~/courseforge.git/hooks/post-receive"
git remote add "$NAME" "$HOST:courseforge.git" 2>/dev/null || git remote set-url "$NAME" "$HOST:courseforge.git"
echo "ready: git push $NAME $BRANCH"
