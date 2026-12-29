#!/usr/bin/env bash
# scorecard-done.sh — is this bead's scorecard terminal?
#
# Reads ONE scorecard from stdin. Exit 0 when the bead is DONE, 1 when the
# lane still has work on it.
#
# DONE means either:
#   (a) every numbered criterion row is PASS or MANUAL, or
#   (b) the bead is a CLOSED TERMINAL FAILURE — `**Status:** failed…`,
#       `**Verdict:** ☑ failed …`, and a 40-hex `**Merge sha:**` recorded.
#
# Why (b): the standing rules make a criterion that cannot be met a FAIL row
# with the reason, and the bead closes when the scorecard is updated and the
# merge sha recorded. A FAIL row alone still keeps the bead open (it is a
# failure being worked, or one whose PR is not merged yet). But a merged
# terminal-failure bead is finished, and a picker that only knew "all rows
# PASS/MANUAL" re-dispatched B39 forever after it honestly failed on
# 2026-12-28 — every tick, a new prompt for a bead that was already closed.
set -uo pipefail

content=$(cat)

rows=$(printf '%s\n' "$content" | grep -cE '^\| [0-9]+ \|' || true)
# A PASS cell may carry a parenthetical - "PASS (DOM contract; visual render
# MANUAL)" is a PASS. `PASS\b` needs a word boundary, so "PASSED" does not match.
pass=$(printf '%s\n' "$content" | grep -cE '^\| [0-9]+ \|.*\| *PASS\b[^|]*\|' || true)
# MANUAL is a criterion this host cannot check; it counts toward done.
manual=$(printf '%s\n' "$content" | grep -cE '^\| [0-9]+ \|.*\| *MANUAL\b[^|]*\|' || true)
if [ "$rows" -gt 0 ] && [ "$rows" -eq $((pass + manual)) ]; then
  exit 0
fi

status_failed=$(printf '%s\n' "$content" | grep -cE '^\*\*Status:\*\*[[:space:]]*failed\b' || true)
verdict_failed=$(printf '%s\n' "$content" | grep -cE '^\*\*Verdict:\*\*[[:space:]]*(☑|\[x\]|x)?[[:space:]]*failed\b' || true)
merge_sha=$(printf '%s\n' "$content" | grep -cE '^\*\*Merge sha:\*\*[^0-9a-f]*[0-9a-f]{40}\b' || true)
if [ "$status_failed" -gt 0 ] && [ "$verdict_failed" -gt 0 ] && [ "$merge_sha" -gt 0 ]; then
  exit 0
fi

exit 1
