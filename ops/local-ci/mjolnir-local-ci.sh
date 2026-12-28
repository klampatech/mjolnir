#!/usr/bin/env bash
# mjolnir-local-ci.sh — run Mjölnir's own gate against a PR's head sha, in an
# isolated worktree, then write the GREEN MARKER the merge gate reads.
#
# WHY (Kyle, 2026-12-17): *"just have the loop run the tests locally for each
# PR, if they pass, we can merge them. No github actions needed."*
#
# GitHub Actions on this account is billing-blocked: every job refuses to
# START, so the hosted gate can never go green and the lanes' own merges are
# impossible. This is the local stand-in. For Mjölnir the CI is ONE command —
# `scripts/gate.sh` — because the repo's gate is the authority on "done":
#
#   1. the unit suite          (node --test tests/)
#   2. the 36 table invariants (node tests/thors-hammer-tables.mjs)
#   3. the spec layout + the spec's provenance + the repo layout
#   4. THE LAW — no tracked *.dat/*.gme/*.xfs, no refs/ directory
#   5. syntax
#
# The green marker lands at:
#     ~/.hermes/state/mjolnir/local-ci/green/<head-sha>.green
# and NAMES the sha it ran against, so a moved head invalidates it — the same
# staleness rule the hosted gate has. Fail closed: no marker, no merge.
#
# usage:  mjolnir-local-ci.sh <pr-number> <branch-or-sha> [--repo <path>]
#
# Exit code: 0 = the gate is green (marker written), 1 = the gate failed,
# 2 = setup failed (no marker is written).
set -uo pipefail

PR=""
TARGET=""
REPO="${MJOLNIR_REPO:-$HOME/Development/mjolnir}"

while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="${2:?--repo needs a path}"; shift 2 ;;
    -*) echo "unknown flag: $1" >&2; exit 2 ;;
    *)
      if [ -z "$PR" ]; then PR="$1"; else TARGET="$1"; fi
      shift ;;
  esac
done

[ -n "$TARGET" ] || { echo "usage: mjolnir-local-ci.sh <pr-number> <branch-or-sha> [--repo <path>]" >&2; exit 2; }
[ -d "$REPO/.git" ] || [ -f "$REPO/.git" ] || { echo "no git repo at $REPO" >&2; exit 2; }

STATE="$HOME/.hermes/state/mjolnir/local-ci"
GREEN_DIR="$STATE/green"
LOGDIR="$STATE/logs"
mkdir -p "$GREEN_DIR" "$LOGDIR"

# The marker is keyed by the SHA — never by the PR number. A PR whose head
# moved has a different sha, so an old marker cannot be reused.
SHA="$(git -C "$REPO" rev-parse --verify "$TARGET^{commit}" 2>/dev/null)" || {
  echo "cannot resolve '$TARGET' to a commit in $REPO" >&2; exit 2; }
SHORT="${SHA:0:7}"
NAME="pr-${PR:-sha}"
LOG="$LOGDIR/$NAME-$SHORT.log"

# A worktree for this PR may exist from an earlier run — the head may have
# moved, so the worktree is rebuilt from scratch every time.
WT="$HOME/.mjolnir/wt/local-ci-${PR:-$SHORT}"
mkdir -p "$(dirname "$WT")"
git -C "$REPO" worktree remove --force "$WT" >/dev/null 2>&1 || rm -rf "$WT"
git -C "$REPO" worktree prune >/dev/null 2>&1

say() { printf '%s\n' "$*"; echo "$*" >>"$LOG"; }

# Run a command with its output BOTH on stdout and in the log — the log is
# the evidence, so nothing a step prints may go missing from it.
run() { "$@" 2>&1 | tee -a "$LOG"; return "${PIPESTATUS[0]}"; }

say "=== mjolnir local CI ==="
say "pr:       $PR"
say "target:   $TARGET"
say "sha:      $SHA"
say "repo:     $REPO"
say "worktree: $WT"
say "date:     $(date -Is)"
say "host:     $(uname -srm)"

if ! git -C "$REPO" worktree add --detach "$WT" "$SHA" >/dev/null 2>&1; then
  say "FAILED: cannot create the worktree at $WT"
  exit 2
fi

cd "$WT" || { say "FAILED: no worktree at $WT"; exit 2; }

say ""
say "--- step 1/1: scripts/gate.sh ---"
run ./scripts/gate.sh || {
  say "RESULT: FAIL (the gate is red)"
  rm -f "$GREEN_DIR/$SHA.green"
  exit 1
}

# ── the green marker ────────────────────────────────────────────────────
MARKER="$GREEN_DIR/$SHA.green"
{
  echo "sha=$SHA"
  echo "pr=$PR"
  echo "target=$TARGET"
  echo "when=$(date -Is)"
  echo "steps=1/1"
  echo "gate=scripts/gate.sh"
  echo "log=$LOG"
} >"$MARKER"

say ""
say "RESULT: ALL GREEN (the gate is green at $SHORT)"
say "marker: $MARKER"
say "date:   $(date -Is)"

# The worktree is kept on failure (to read the log) and dropped on success
# (nothing in it is needed afterwards).
git -C "$REPO" worktree remove --force "$WT" >/dev/null 2>&1

say ""
say "LOCAL CI: GREEN ($SHORT)"
exit 0
