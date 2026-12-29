#!/usr/bin/env bash
# scripts/playtest.sh — the one command: play the build, prove the frame, say so.
#
#   ./scripts/playtest.sh          reuse the live tailnet host when it is
#                                  healthy, else start a host on a free port
#   ./scripts/playtest.sh <url>   play against a given host (a test points
#                                  it at a fixture; a dead port must fail)
#
# It starts the host (or reuses the live one), waits for /health, walks the
# whole path in a real browser — title → Play → ready room → Mark ready →
# battle → aim → FIRE — and asserts each step (tests/browser/
# b48_playtest_probe.py). Screenshots go to docs/playtest/ (title, room,
# battle, after-shot): evidence, not assets — committed only when Kyle
# asks, never by this script. The verdict is ONE line — the URL, the turn
# before and after the shot, the console error count, and the render
# budget (median + p95 frame time over 120 frames). Any failing step exits
# non-zero; the probe fails (non-zero, no JSON) when Chromium cannot
# launch — it never skips.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

URL="${1:-${MJOLNIR_PLAYTEST_URL:-}}"
URL="${URL%/}"   # a trailing slash would make /health become //health
LIVE_URL="${MJOLNIR_LIVE_URL:-http://100.95.111.112:8899}"
LIVE_URL="${LIVE_URL%/}"
PROBE="tests/browser/b48_playtest_probe.py"
SHOTS="docs/playtest"
HEALTH_TIMEOUT="${MJOLNIR_PLAYTEST_HEALTH_TIMEOUT:-15}"

CHILD=""
cleanup() { [ -n "$CHILD" ] && kill "$CHILD" 2>/dev/null; return 0; }
trap cleanup EXIT

fail() { printf 'playtest FAIL: %s\n' "$*" >&2; exit 1; }

health_body() { curl -s -m 5 "$1/health" 2>/dev/null; }

# Wait for /health to answer 200 {"status":"ok",...}. $2=1 fails fast on a
# refused connection (a dead port never comes back); $2=0 retries until the
# timeout (a host we just spawned is still binding).
wait_health() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) body rc fast="${2:-0}"
  while :; do
    body="$(curl -s -m 5 "$1/health" 2>/dev/null)"; rc=$?
    if [ "$fast" = 1 ] && [ "$rc" -eq 7 ]; then
      fail "host not reachable at $1 (connection refused) — is it running?"
    fi
    if [ "$rc" -eq 0 ] && printf '%s' "$body" | grep -q '"status":"ok"'; then
      return 0
    fi
    [ "$SECONDS" -lt "$deadline" ] || fail "host at $1 never answered /health ok (${body:-no answer})"
    sleep 0.5
  done
}

# 1. an explicit URL (fixture / test) — fail fast on a dead port;
# 2. the live tailnet host — reuse it when it is healthy;
# 3. otherwise start our own host on a free port.
if [ -n "$URL" ]; then
  BASE="$URL"
  wait_health "$BASE" 1
elif health_body "$LIVE_URL" | grep -q '"status":"ok"'; then
  BASE="$LIVE_URL"
else
  BASE=""
  for _ in 1 2 3 4 5; do
    PORT=$((8800 + RANDOM % 300))
    CHILD=$(MJOLNIR_HOST=127.0.0.1 MJOLNIR_PORT="$PORT" node server/server.js & echo $!)
    if wait_health "http://127.0.0.1:$PORT" 0; then
      BASE="http://127.0.0.1:$PORT"
      break
    fi
    kill "$CHILD" 2>/dev/null
    CHILD=""
  done
  [ -n "$BASE" ] || fail "could not start a host on a free port"
fi

ERRLOG="$(mktemp)"
if ! REPORT="$(python3 "$PROBE" "$BASE" "$SHOTS" 2>"$ERRLOG")"; then
  sed 's/^/   /' "$ERRLOG" >&2
  rm -f "$ERRLOG"
  fail "a step failed in the browser path (see above)"
fi
rm -f "$ERRLOG"

# The verdict — one line: URL, turn before → after, console error count,
# and the render budget over 120 frames.
VERDICT="$(printf '%s\n' "$REPORT" | tail -1 | node -e '
  let s = "";
  process.stdin.on("data", (d) => { s += d; });
  process.stdin.on("end", () => {
    const r = JSON.parse(s.trim().split("\n").pop());
    process.stdout.write(
      `playtest OK url=${r.url} turn=${r.turn_before}->${r.turn_after}` +
      ` console_errors=${r.console_errors}` +
      ` render=median ${r.render.median_ms}ms p95 ${r.render.p95_ms}ms (${r.render.frames} frames)`
    );
  });' 2>/dev/null)" || fail "the probe report is unreadable"

printf '%s\n' "$VERDICT"