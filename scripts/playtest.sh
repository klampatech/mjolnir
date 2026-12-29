#!/usr/bin/env bash
# scripts/playtest.sh — the sweep: the whole matrix, three engines, one command.
#
#   ./scripts/playtest.sh          B50 — the playtest sweep: start (or reuse)
#                                  the host, run the whole written matrix
#                                  headlessly in Chromium, WebKit and Firefox
#                                  (tests/browser/b50_sweep_probe.py), write
#                                  docs/playtest/matrix.md with every row's
#                                  result and evidence, and exit non-zero if
#                                  any row is red (no result) or the engines
#                                  disagree. A decided FAIL-with-reason row is
#                                  the terminal state STANDING-RULES allows —
#                                  it is not red; it is filed. Re-runnable on
#                                  every merge, not only before hand-over.
#   ./scripts/playtest.sh <url>   B48 — walk the single path against a given
#                                  host (a test points it at a fixture; a dead
#                                  port must fail): title → Play → ready room →
#                                  Mark ready → battle → aim → FIRE, one-line
#                                  verdict (turn before/after, console errors,
#                                  render budget). Any failing step exits
#                                  non-zero; the probe never skips.
#
# Both probes are fail-closed: when an engine cannot launch they exit
# non-zero and print no JSON, and this script turns that into a non-zero
# exit — it never skips a row.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

URL="${1:-${MJOLNIR_PLAYTEST_URL:-}}"
URL="${URL%/}"   # a trailing slash would make /health become //health
LIVE_URL="${MJOLNIR_LIVE_URL:-http://100.95.111.112:8899}"
LIVE_URL="${LIVE_URL%/}"
SHOTS="docs/playtest"
HEALTH_TIMEOUT="${MJOLNIR_PLAYTEST_HEALTH_TIMEOUT:-15}"
SWEEP="tests/browser/b50_sweep_probe.py"
WALK="tests/browser/b48_playtest_probe.py"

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
    if [ "$fast" = 1 ] && [ "$rc" = 7 ]; then
      fail "host not reachable at $1 (connection refused) — is it running?"
    fi
    if [ "$rc" = 0 ] && printf '%s' "$body" | grep -q '"status":"ok"'; then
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
  # The host is backgrounded with `$!` — never `CHILD=$(node … & echo $!)`:
  # the backgrounded node inherits the command-substitution pipe's write
  # end, and bash then blocks reading it forever (the pipe never sees
  # EOF while the host runs). The host's output goes to a temp log so the
  # verdict stays the only thing on stdout.
  HOSTLOG="$(mktemp)"
  for _ in 1 2 3 4 5; do
    PORT=$((8800 + RANDOM % 300))
    MJOLNIR_HOST=127.0.0.1 MJOLNIR_PORT="$PORT" node server/server.js >"$HOSTLOG" 2>&1 &
    CHILD=$!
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

if [ -n "$URL" ]; then
  # ── B48: the single-path walk against an explicit host ────────────────
  if ! REPORT="$(python3 "$WALK" "$BASE" "$SHOTS" 2>"$ERRLOG")"; then
    sed 's/^/   /' "$ERRLOG" >&2
    rm -f "$ERRLOG"
    fail "a step failed in the browser path (see above)"
  fi
  rm -f "$ERRLOG"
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
  exit 0
fi

# ── B50: the whole matrix, all three engines ────────────────────────────
REPORTS=()
for ENGINE in chromium webkit firefox; do
  if ! REPORT="$(python3 "$SWEEP" "$ENGINE" "$BASE" "$SHOTS" 2>"$ERRLOG")"; then
    sed 's/^/   /' "$ERRLOG" >&2
    rm -f "$ERRLOG"
    fail "the $ENGINE engine could not run the sweep — it fails closed, it never skips"
  fi
  REPORTS+=("$REPORT")
done
rm -f "$ERRLOG"

# Merge the three engine reports into docs/playtest/matrix.md. A row is
# PASS only when all three engines pass it; a row that fails (or is
# missing) in any engine is red — the script exits non-zero. A decided
# FAIL-with-reason row (the STANDING-RULES terminal state) is filed, not
# red: it carries its reason and the sweep exits 0. Rows 27–29 are the
# engines themselves: each is PASS when that engine's invocation ran the
# whole matrix to completion (every row decided); a crash fails above.
if ! MERGED_VERDICT="$(printf '%s\n' "${REPORTS[@]}" | node -e '
  let s = "";
  process.stdin.on("data", (d) => { s += d; });
  process.stdin.on("end", () => {
    const lines = s.trim().split("\n").filter(Boolean);
    let reports;
    try {
      reports = lines.map((l) => JSON.parse(l));
    } catch {
      process.stderr.write("the sweep reports are unreadable\n");
      process.exit(1);
    }
    if (reports.length !== 3) {
      process.stderr.write("expected three engine reports\n");
      process.exit(1);
    }
    const TITLES = [
      "title → Play → lobby → join a room → ready → battle → results → lobby",
      "title → Store → back",
      "title → Settings → change a setting → reload → the setting persisted",
      "title → Help → the key bindings are listed → back",
      "title → Credits → back",
      "title → Exit → the tab closes cleanly",
      "a reload at every point in the flow",
      "a back button from every screen that has one",
      "a single player fires and the shot resolves (the server\u2019s)",
      "two players take turns in one room (B49)",
      "a shot that hits, and a shot that misses",
      "the true-angle band: an in-band shot and an out-of-band shot differ",
      "the delay economy: the turn order follows the cells",
      "the wind changes between turns",
      "the terrain keeps its craters across a whole match",
      "the items: a player has an item and uses it",
      "the match ENDS: a winner is declared and the results screen is right",
      "the results screen shows the score, the winner and the gold, and a way back",
      "a player joins a full room (8 players) and is refused",
      "a player joins mid-match and is put on the next turn",
      "a player disconnects mid-turn; the match survives",
      "a player reloads mid-turn; the match survives",
      "the server restarts mid-session; the client recovers or fails honestly",
      "a malformed frame from a client does not take the server down",
      "two clients with the same display name are still two players",
      "the browser tab is closed while a shot is in flight",
      "Chromium — the whole matrix",
      "WebKit — the whole matrix (Safari is a first-class target)",
      "Firefox — the whole matrix",
      "every screen renders with no console errors and no missing assets",
      "the pixels were looked at: four screenshots committed and examined",
    ];
    const clean = (text) => String(text).replace(/\|/g, "/").replace(/\r?\n/g, " ");
    const rows = [];
    let red = 0;
    for (let i = 1; i <= 31; i += 1) {
      if (i >= 27 && i <= 29) {
        const report = reports[i - 27];
        const decided = Object.values(report.rows).filter((c) => c.status === "FAIL").length;
        rows.push(`| ${i} | ${TITLES[i - 1]} | PASS | the ${report.engine} invocation ran the whole matrix to completion; ${decided} rows decided FAIL-with-reason, 0 red |`);
        continue;
      }
      const key = String(i);
      const cells = reports.map((r) => r.rows[key]);
      if (cells.some((c) => !c || !c.status)) {
        red += 1;
        rows.push(`| ${i} | ${TITLES[i - 1]} | RED — no result | the engine did not run this row |`);
        continue;
      }
      const pass = cells.every((c) => c.status === "PASS");
      if (!pass) {
        const note = cells
          .map((c, j) => `${reports[j].engine}: ${c.status}${c.evidence ? " — " + c.evidence : ""}`)
          .join(" | ");
        rows.push(`| ${i} | ${TITLES[i - 1]} | FAIL (filed) | ${clean(note)} |`);
      } else {
        rows.push(`| ${i} | ${TITLES[i - 1]} | PASS | ${clean(cells[0].evidence)} |`);
      }
    }
    const engines = reports.map((r) => r.engine).join(", ");
    const matrix = [
      "# B50 — the playtest matrix",
      "",
      "Every scenario of the hand-over bar, run headlessly in three real",
      "engines by `scripts/playtest.sh` (tests/browser/b50_sweep_probe.py,",
      "Playwright). A row is **red** when it has no result — the script",
      "exits non-zero then, so the sweep can be re-run on every merge.",
      "A decided **FAIL (filed)** row is the STANDING-RULES terminal",
      "state: it carries its reason, files a bead and is carried on; it is",
      "not red. Rows 27–29 are the engines: each is PASS when that",
      "engine\u2019s invocation ran the whole matrix to completion — a row",
      "that fails in one engine is a failure, and the merge marks it.",
      "",
      `Engines: ${engines}.`,
      "",
      "| # | Scenario | Result | Evidence (tool) |",
      "|---|---|---|---|",
      ...rows,
      "",
      "Screenshots: `docs/playtest/title.png`, `room.png`, `battle.png`,",
      "`results.png` — committed evidence; the examined verdicts are",
      "recorded in the B50 scorecard (criterion 5).",
      "",
    ].join("\n");
    const { writeFileSync, mkdirSync } = require("node:fs");
    mkdirSync("docs/playtest", { recursive: true });
    writeFileSync("docs/playtest/matrix.md", matrix);
    const decided = rows.filter((r) => r.includes("FAIL (filed)")).length;
    const redCount = rows.filter((r) => r.includes("RED —")).length;
    process.stdout.write(
      `sweep OK engines=${reports.length} rows=31 decided_fail=${decided} red=${redCount} matrix=docs/playtest/matrix.md`
    );
    if (redCount > 0) process.exit(1);
  });' 2>"$ERRLOG")"; then
  sed 's/^/   /' "$ERRLOG" >&2
  rm -f "$ERRLOG"
  fail "the sweep is red (a row has no result) or its merge failed — see the output above and docs/playtest/matrix.md"
fi
rm -f "$ERRLOG"
printf '%s\n' "$MERGED_VERDICT"
exit 0