#!/usr/bin/env bash
# scripts/sync-watchdog.sh — push the repo's watchdog out to where cron can
# find it.
#
# THE REPO COPY IS CANONICAL. The deployed copy at ~/.hermes/scripts/ is what
# the cron job runs, and it MUST be a real file there: the cron runner
# resolves the script path and refuses anything that escapes
# ~/.hermes/scripts/ - so a symlink into the repo is rejected outright
# ("script path escapes the scripts directory via traversal").
#
# That means the deployed copy can drift, so the gate checks it: the
# "watchdog drift" stage compares every deployed copy with the repo copy and
# fails if they differ. Run this after editing ops/watchdog/.
#
#   ./scripts/sync-watchdog.sh          push
#   ./scripts/sync-watchdog.sh --check  check only (what the gate does)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/ops/watchdog"
DST="${HOME}/.hermes/scripts"
CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

rc=0
for f in "$SRC"/*.sh; do
  name="$(basename "$f")"
  target="$DST/$name"
  if [ "$CHECK" -eq 1 ]; then
    if ! cmp -s "$f" "$target"; then
      echo "DRIFT: $name differs from $target"
      rc=1
    fi
  else
    install -m 755 "$f" "$target"
    echo "synced $name -> $target"
  fi
done

[ "$CHECK" -eq 1 ] && [ "$rc" -eq 0 ] && echo "every deployed watchdog matches the repo copy"
exit $rc
