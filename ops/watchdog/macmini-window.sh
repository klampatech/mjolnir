#!/usr/bin/env bash
# macmini-window.sh — what the Mac mini route may do RIGHT NOW.
#
# TWO ANSWERS, ONE FILE, because they are the same fact:
#
#   tone    1 when we are inside Tone's window (the Mac mini is NOT ours),
#           0 when we are outside it (the box is ours).
#   grace   the seconds a lane may keep talking to the Mac mini AFTER the
#           watchdog has already decided the lane must leave it.
#           ZERO inside Tone's window: the box is his GPU then, so the lane
#           must come off it NOW - a turn in flight is not worth one more
#           second of contention against his bot. The switch kills the
#           in-flight turn, and that is the honest price of the window.
#           LONG outside it: the box is ours and the turn is our own work,
#           so letting it finish is worth the wait.
#
# WHY A SEPARATE FILE. The watchdog is one long script that decides and
# then acts, and a decision that cannot be exercised is a decision that
# drifts. This file is the DECISION with no side effects, so the tests can
# drive it — the same reason macmini-model-id.sh is its own file.
#
# The window is a clock fact, so the clock is overridable for the tests:
#   MJOLNIR_TONE_WINDOW=1  -> always inside
#   MJOLNIR_TONE_WINDOW=0  -> always outside
# Unset -> read the real clock.
set -uo pipefail

# Tone's fork bot owns the Mac mini's GPU 08:00-12:00 CST, WEEKDAYS ONLY.
TONE_WINDOW_START="${MJOLNIR_TONE_WINDOW_START:-8}"
TONE_WINDOW_END="${MJOLNIR_TONE_WINDOW_END:-12}"
# Seconds a lane may keep the Mac mini after being told to leave it.
GRACE_TONE="${MJOLNIR_TONE_GRACE:-0}"
GRACE_OURS="${MJOLNIR_OURS_GRACE:-1800}"

tone_window() {
  case "${MJOLNIR_TONE_WINDOW:-}" in
    1) return 0 ;;
    0) return 1 ;;
  esac
  local h dow
  h=$(TZ=America/Chicago date +%H); h=$((10#$h))
  dow=$(TZ=America/Chicago date +%u)     # 1=Mon .. 7=Sun
  [ "$dow" -ge 6 ] && return 1           # WEEKDAYS ONLY
  [ "$h" -ge "$TONE_WINDOW_START" ] && [ "$h" -lt "$TONE_WINDOW_END" ]
}

case "${1:-}" in
  tone)  tone_window && echo 1 || echo 0 ;;
  grace) tone_window && echo "$GRACE_TONE" || echo "$GRACE_OURS" ;;
  *) echo "usage: macmini-window.sh tone|grace" >&2; exit 64 ;;
esac
