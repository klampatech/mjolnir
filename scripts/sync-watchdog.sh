#!/usr/bin/env bash
# scripts/sync-watchdog.sh — push the repo's watchdog out to where cron can
# find it.
#
# THE DEPLOYED COPY TRACKS MAIN, NOT WHICHEVER WORKTREE YOU ARE IN.
#
# The deployed copy at ~/.hermes/scripts/ is what the cron job runs, and it
# MUST be a real file there: the cron runner resolves the script path and
# refuses anything that escapes ~/.hermes/scripts/ - so a symlink into the
# repo is rejected outright ("script path escapes the scripts directory via
# traversal").
#
# It used to be compared with the WORKING TREE's copy - which meant every
# worktree (this one, and the three lanes') had to agree with the one
# deployed file, and they cannot: a lane's branch is always a little behind
# main, so the moment a bead is filed (which adds it to the bar watcher's
# list) the lanes' gates and mine disagreed about the same file, and the
# "watchdog drift" stage went red in whichever worktree was not the one
# that synced last. The fix: the deployed copy is a deployment of MAIN.
# Nobody deploys an unmerged watchdog - the cron runs what has been merged,
# which is exactly what it should run.
#
#   ./scripts/sync-watchdog.sh          push main's copies out
#   ./scripts/sync-watchdog.sh --check  check only (what the gate does)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/ops/watchdog"
DST="${HOME}/.hermes/scripts"
CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

rc=0

# The canonical copy of one watchdog: main's, when main is reachable. Falls
# back to the working tree when there is no origin/main (a fresh clone, a
# network-less box) - the check then still means something.
canonical() {
  local name="$1" out="$TMP/$1"
  if git -C "$ROOT" show "origin/main:ops/watchdog/$name" >"$out" 2>/dev/null; then
    echo "$out"
  else
    echo "$SRC/$name"
  fi
}

for f in "$SRC"/*.sh; do
  name="$(basename "$f")"
  target="$DST/$name"
  want="$(canonical "$name")"
  if [ "$CHECK" -eq 1 ]; then
    if ! cmp -s "$want" "$target"; then
      echo "DRIFT: $name differs from main's copy ($target)"
      rc=1
    fi
  else
    install -m 755 "$want" "$target"
    echo "synced $name -> $target"
  fi
done

[ "$CHECK" -eq 1 ] && [ "$rc" -eq 0 ] && echo "every deployed watchdog matches main's copy"
exit $rc
