#!/usr/bin/env bash
# scripts/health-check.sh — the health watch. SILENT unless something is wrong.
#
# A script-only job: it hits /health and the static routes of the host,
# checks the private paths stay private, and compares the running build's
# SHA with origin/main — so the merge gate and the live host cannot drift
# apart unnoticed. A dead host that nobody notices is the worst failure
# mode this project has; this watch is the alarm.
#
#   ./scripts/health-check.sh [url]     url defaults to the tailnet live host
#   MJOLNIR_URL=... MJOLNIR_BUILD_SHA=...   tests point it at a fixture
#
# Everything fine → prints NOTHING (empty stdout) and exits 0 (a test
# asserts the empty stdout). Anything wrong → loud lines on stdout and a
# non-zero exit: a MISMATCH build SHA is reported loudly, never silently.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

URL="${1:-${MJOLNIR_URL:-http://100.95.111.112:8899}}"
URL="${URL%/}"   # a trailing slash would make /health become //health
APP_HOME="${MJOLNIR_APP_HOME:-$HOME/.local/share/mjolnir}"
PROBLEMS=0

say() { printf '%s\n' "$*"; }
code() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$1" 2>/dev/null; }

# ── /health: up and not degraded ──────────────────────────────────────────
BODY="$(curl -s -m 5 "$URL/health" 2>/dev/null)"
if [ -z "$BODY" ]; then
  say "health: no answer from $URL/health — the host is down"
  PROBLEMS=1
elif ! printf '%s' "$BODY" | grep -q '"status":"ok"'; then
  say "health: $URL/health is not ok: $BODY"
  PROBLEMS=1
fi

# ── the static routes answer, the private paths stay private ──────────────
for p in / /shared/protocol.js /art/src/palette.js /styles.css; do
  C="$(code "$URL$p")"
  if [ "$C" != "200" ]; then
    say "route: $p answered $C (want 200)"
    PROBLEMS=1
  fi
done
for p in /server/server.js /queue/ /tools/; do
  C="$(code "$URL$p")"
  if [ "$C" != "404" ]; then
    say "private: $p answered $C (want 404)"
    PROBLEMS=1
  fi
done

# ── the running build's SHA matches origin/main ───────────────────────────
EXPECTED="${MJOLNIR_EXPECT_SHA:-$(git -C "$ROOT" rev-parse origin/main 2>/dev/null)}"
if [ -z "$EXPECTED" ]; then
  say "build: cannot resolve origin/main — the watch cannot check the build"
  PROBLEMS=1
  EXPECTED="<unknown>"
fi

ACTUAL="${MJOLNIR_BUILD_SHA:-}"
if [ -z "$ACTUAL" ] && [ -f "$APP_HOME/current/BUILD_SHA" ]; then
  ACTUAL="$(tr -d '[:space:]' < "$APP_HOME/current/BUILD_SHA")"
fi
if [ -z "$ACTUAL" ]; then
  # A checkout-run host: read the SHA off the listening process's own tree.
  PORT="$(printf '%s' "$URL" | sed -E 's#^https?://[^:/]+:([0-9]+).*#\1#')"
  PID="$(ss -ltnp 2>/dev/null | awk -v pat=":$PORT\$" '$4 ~ pat {print}' | grep -oE 'pid=[0-9]+' | head -1 | cut -d= -f2)"
  if [ -n "$PID" ]; then
    CWD="$(readlink "/proc/$PID/cwd" 2>/dev/null)"
    if [ -n "$CWD" ]; then
      ACTUAL="$(git -C "$CWD" rev-parse HEAD 2>/dev/null)"
    fi
  fi
fi

if [ -z "$ACTUAL" ]; then
  say "build: the running build's SHA is UNKNOWN — cannot prove it serves main"
  PROBLEMS=1
elif [ "$ACTUAL" != "$EXPECTED" ]; then
  say "build: MISMATCH — running $ACTUAL != origin/main $EXPECTED (the host is not serving current main)"
  PROBLEMS=1
fi

if [ "$PROBLEMS" -ne 0 ]; then
  exit 1
fi
exit 0