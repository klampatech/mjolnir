#!/usr/bin/env bash
# deploy/deploy.sh — idempotent release deploy for the mjolnir game server.
#
# Copies the tracked tree (git archive of HEAD — .git never travels) into a
# versioned release directory, points `current` at it, and restarts the
# systemd user unit. The unit's WorkingDirectory is the release directory,
# OUTSIDE the git checkout; no step ever writes into the repo.
#
#   ./deploy/deploy.sh --check   print the planned actions, exit 0
#   ./deploy/deploy.sh           deploy and restart
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_HOME="${MJOLNIR_APP_HOME:-$HOME/.local/share/mjolnir}"
RELEASES="$APP_HOME/releases"
UNIT="mjolnir.service"

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE="$RELEASES/$STAMP"

if [ "$CHECK" = 1 ]; then
  echo "would copy $REPO (git archive HEAD) -> $RELEASE"
  echo "would point $APP_HOME/current -> $RELEASE"
  echo "would run: systemctl --user daemon-reload; systemctl --user restart $UNIT"
  exit 0
fi

mkdir -p "$RELEASES"
git -C "$REPO" archive HEAD | tar -x -C "$RELEASE"
ln -sfn "$RELEASE" "$APP_HOME/current"

# The unit file itself is installed once by hand (see OPERATIONS.md); here we
# only restart. `restart || start` keeps it idempotent on a stopped unit.
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user restart "$UNIT" 2>/dev/null || systemctl --user start "$UNIT"

echo "deployed $RELEASE; current -> $(readlink -f "$APP_HOME/current")"