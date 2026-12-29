#!/usr/bin/env bash
# deploy/deploy.sh — idempotent release deploy for the mjolnir game server.
#
# Copies the tracked tree (git archive — .git never travels) into a versioned
# release directory, points `current` at it, stamps the deployed commit's SHA
# into BUILD_SHA (the health watch compares it with origin/main so the merge
# gate and the host cannot drift apart unnoticed), and restarts the systemd
# user unit. The unit's WorkingDirectory is the release directory, OUTSIDE
# the git checkout; no step ever writes into the repo.
#
#   ./deploy/deploy.sh --check   print the planned actions, exit 0
#   ./deploy/deploy.sh           deploy and restart
#
# The deployed ref defaults to HEAD; MJOLNIR_DEPLOY_REF names another ref
# (the lane deploys `origin/main` after a merge, so the host always serves
# current main without checking out anything).
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_HOME="${MJOLNIR_APP_HOME:-$HOME/.local/share/mjolnir}"
RELEASES="$APP_HOME/releases"
UNIT="mjolnir.service"
REF="${MJOLNIR_DEPLOY_REF:-HEAD}"

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE="$RELEASES/$STAMP"

if [ "$CHECK" = 1 ]; then
  echo "would copy $REPO (git archive $REF) -> $RELEASE"
  echo "would stamp $RELEASE/BUILD_SHA ($(git -C "$REPO" rev-parse "$REF" 2>/dev/null || echo '<unresolved>'))"
  echo "would point $APP_HOME/current -> $RELEASE"
  echo "would run: systemctl --user daemon-reload; systemctl --user restart $UNIT"
  exit 0
fi

mkdir -p "$RELEASE"
git -C "$REPO" archive "$REF" | tar -x -C "$RELEASE"
git -C "$REPO" rev-parse "$REF" > "$RELEASE/BUILD_SHA"
ln -sfn "$RELEASE" "$APP_HOME/current"

# The unit file itself is installed once by hand (see OPERATIONS.md); here we
# only restart. `restart || start` keeps it idempotent on a stopped unit.
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user restart "$UNIT" 2>/dev/null || systemctl --user start "$UNIT"

echo "deployed $RELEASE; current -> $(readlink -f "$APP_HOME/current")"