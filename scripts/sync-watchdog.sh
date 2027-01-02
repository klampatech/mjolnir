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
# B162: when origin/main cannot be resolved, NEVER fall back to the working
# tree of a branch. The old fallback installed a lane's in-progress watchdog
# into ~/.hermes/scripts/ (where cron runs it) and made the gate disagree
# with the script that was supposed to fix it. The only working-tree
# fallback left is a local repository that has NO origin at all and is on
# main (the fresh-local-clone case); a branch that is not main is refused
# loudly, naming the branch.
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

die() {
  printf 'sync-watchdog: %s\n' "$*" >&2
  exit 2
}

branch_name() {
  git -C "$ROOT" symbolic-ref --quiet --short HEAD 2>/dev/null || echo "detached HEAD"
}

# Resolve where the canonical copies come from ONCE, before touching the
# deployed path: origin/main when it resolves, else only a local repo with
# no origin that is on main. Anything else refuses before writing a byte.
MODE=""
if git -C "$ROOT" rev-parse --verify --quiet "origin/main^{commit}" >/dev/null 2>&1; then
  MODE="origin"
else
  branch="$(branch_name)"
  if git -C "$ROOT" remote 2>/dev/null | grep -qx "origin"; then
    die "origin/main cannot be resolved (branch '$branch'): refusing to install the working tree's copy; fetch origin/main or run from main"
  fi
  if [ "$branch" != "main" ]; then
    die "origin/main cannot be resolved and the working tree is on branch '$branch', not main: refusing to install the working tree's copy"
  fi
  MODE="worktree"
fi

if [ "$CHECK" -eq 0 ]; then
  mkdir -p "$DST" || die "cannot create $DST"
fi

# One file, one decision: is the deployed copy main's, or is it drifted?
sync_one() {
  name="$1"
  target="$DST/$name"
  if [ "$MODE" = "origin" ]; then
    want="$TMP/$name"
    git -C "$ROOT" show "origin/main:ops/watchdog/$name" >"$want" 2>/dev/null \
      || die "origin/main has no ops/watchdog/$name: refusing to install the working tree's copy"
  else
    want="$SRC/$name"
  fi
  if [ "$CHECK" -eq 1 ]; then
    if ! cmp -s "$want" "$target"; then
      echo "DRIFT: $name differs from main's copy ($target)"
      rc=1
    fi
  else
    install -m 755 "$want" "$target" || die "cannot install $target"
    echo "synced $name -> $target"
  fi
}

if [ "$MODE" = "origin" ]; then
  # The FILE SET comes from the canonical source too, not from the working
  # tree. A branch that ADDS a watchdog file must not make --check call that
  # file drift (it is not deployed, so there is nothing to drift from) and
  # must not install it (nobody deploys an unmerged watchdog). Main's own
  # ops/watchdog/ listing makes both true by construction: the deployed set
  # is exactly main's set, whichever worktree this is run from.
  names="$(git -C "$ROOT" ls-tree --name-only origin/main ops/watchdog/ 2>/dev/null \
            | sed 's|^ops/watchdog/||' | grep '\.sh$' || true)"
  [ -n "$names" ] || die "origin/main has no ops/watchdog/*.sh to deploy"
  for name in $names; do
    sync_one "$name"
  done
else
  # The only fallback left is a local repo with NO origin that is on main.
  # There the working tree IS main, so the working tree's own files are the
  # canonical set.
  for f in "$SRC"/*.sh; do
    sync_one "$(basename "$f")"
  done
fi

[ "$CHECK" -eq 1 ] && [ "$rc" -eq 0 ] && echo "every deployed watchdog matches main's copy"
exit $rc
