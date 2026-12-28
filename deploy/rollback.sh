#!/usr/bin/env bash
# deploy/rollback.sh — restore the PREVIOUS release and restart the unit.
#
# Releases live in ~/.local/share/mjolnir/releases/<ts>; `current` is a
# symlink. Rollback points `current` at the newest release that is not the
# one it points at now, then restarts the user unit. Nothing is written
# into the git tree.
#
#   ./deploy/rollback.sh --check   print the planned actions, exit 0
#   ./deploy/rollback.sh           roll back and restart
set -euo pipefail

APP_HOME="${MJOLNIR_APP_HOME:-$HOME/.local/share/mjolnir}"
RELEASES="$APP_HOME/releases"
UNIT="mjolnir.service"

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

CURRENT="$(readlink -f "$APP_HOME/current" 2>/dev/null || true)"
PREV="$(ls -1 "$RELEASES" 2>/dev/null | sort | grep -vx "$(basename "$CURRENT" 2>/dev/null || true)" | tail -1 || true)"

if [ "$CHECK" = 1 ]; then
  if [ -n "$PREV" ]; then
    echo "would point $APP_HOME/current -> $RELEASES/$PREV"
    echo "would run: systemctl --user restart $UNIT"
  else
    echo "nothing to roll back to (no previous release found)"
  fi
  exit 0
fi

if [ -z "$PREV" ]; then
  echo "rollback: no previous release found in $RELEASES" >&2
  exit 1
fi

ln -sfn "$RELEASES/$PREV" "$APP_HOME/current"
systemctl --user restart "$UNIT" 2>/dev/null || systemctl --user start "$UNIT"
echo "rolled back to $RELEASES/$PREV; current -> $(readlink -f "$APP_HOME/current")"