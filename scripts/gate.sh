#!/usr/bin/env bash
# scripts/gate.sh — THE gate.
#
# This is the authority on "done". A bead is not done until this is green.
#
#   ./scripts/gate.sh          run everything
#   ./scripts/gate.sh --quick  skip the slow checks (the loop's inner loop)
#
# Hosted CI never goes green on this account. A red hosted run is NOT a
# regression. This gate is the real thing.
#
# It must finish in well under 30 seconds. A slow gate turns an agent loop
# into a token pump.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

QUICK=0
[ "${1:-}" = "--quick" ] && QUICK=1

FAILURES=0
STEP=""

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
bold()  { printf '\033[1m%s\033[0m\n' "$*"; }

step() {
  STEP="$1"
  printf '\n'
  bold "── $1"
}

fail() {
  red "   FAIL: $1"
  FAILURES=$((FAILURES + 1))
}

pass() {
  green "   ok: $1"
}

# ---------------------------------------------------------------- 1. tests
step "unit tests (node --test tests/)"
# NOTE: `node --test tests/` resolves to tests/index.js, which discovers and
# imports every *.test.mjs under tests/. Node 22 does not search a directory
# given to --test — it resolves the path as a module and fails with
# MODULE_NOT_FOUND. The entry point is what makes the one command work.
# A red suite must NAME the failing test: the tail alone hides it, and a
# gate that says "the unit suite failed" without a name costs the next agent
# a full re-run to find out why.
TEST_OUT="$(mktemp "${TMPDIR:-/tmp}/mjolnir-tests.XXXXXX")"
# The suite must not inherit the caller's PYTHONPATH. A foreign site-packages
# on the path shadows the system python's own packages with binaries built for a
# different ABI (e.g. a cp314 PIL under a 3.13 interpreter), and every browser
# probe then dies on "cannot import name '_imaging'" instead of failing for a
# real reason. The gate is hermetic: it runs against the packages the interpreter
# would have found on its own.
if env -u PYTHONPATH node --test tests/ >"$TEST_OUT" 2>&1; then
  tail -20 "$TEST_OUT"
  pass "the unit suite"
else
  grep -E '^not ok' "$TEST_OUT" || echo "   (no failing test line found in the output)"
  # The WHY, not just the name. A failing test's TAP block carries the
  # assertion message, and without it a hosted failure is undiagnosable: the
  # log said WHICH test failed and nothing about what it wanted. Bounded, so
  # a suite that falls over does not bury the report.
  awk '/^not ok/{p=1;c=0} p{print; c++; if(c>=16) p=0}' "$TEST_OUT" | head -120 | sed 's/^/        /'
  tail -20 "$TEST_OUT"
  fail "the unit suite"
fi
rm -f "$TEST_OUT"

# ------------------------------------------------------- 2. table invariants
step "table invariants"
if node tests/thors-hammer-tables.mjs >/tmp/mjolnir-tables.log 2>&1; then
  pass "$(tail -1 /tmp/mjolnir-tables.log | tr -d '\n')"
else
  fail "the table invariants — see /tmp/mjolnir-tables.log"
  tail -12 /tmp/mjolnir-tables.log | sed 's/^/        /'
fi

# ------------------------------------------------------------ 3. spec layout
step "spec layout"
missing=()
for f in \
  "docs/thors-hammer-1to1/spec.md" \
  "docs/thors-hammer-1to1/unknowns.md" \
  "docs/thors-hammer-1to1/legal-stance.md" \
  "docs/thors-hammer-1to1/tables/mobiles.json" \
  "docs/thors-hammer-1to1/tables/items.json" \
  "docs/thors-hammer-1to1/tables/weather.json" \
  "docs/style-bible.md" \
  "docs/PLAN.md" \
  "queue/STANDING-RULES.md"
do
  [ -f "$f" ] || missing+=("$f")
done
if [ ${#missing[@]} -eq 0 ]; then
  pass "every canonical document is present"
else
  fail "missing: ${missing[*]}"
fi

# Every rule row must carry its provenance and its verdict. A row that
# quietly loses its verdict is a silent wrong answer.
if out=$(node scripts/check-spec-rules.mjs 2>&1); then
  pass "$out"
else
  fail "the spec's provenance — a rule row lost its Prov or Verdict"
  printf '%s\n' "$out" | sed 's/^/        /'
fi

# The repository layout, read OUT OF THE PLAN — not out of a copy of it.
if out=$(node scripts/check-layout.mjs 2>&1); then
  pass "$out"
else
  fail "the repository layout does not match PLAN.md §2"
  printf '%s\n' "$out" | sed 's/^/        /'
fi

# Every bead must have a scorecard, or the lane cannot tell done from not-done.
if [ -d queue/scorecards ]; then
  orphan=0
  for bead in queue/b*.md; do
    [ -e "$bead" ] || continue
    slug="$(basename "$bead" .md)"
    [ -f "queue/scorecards/${slug}-scorecard.md" ] || { echo "        no scorecard for $slug"; orphan=1; }
  done
  if [ "$orphan" -eq 0 ]; then
    pass "every bead has a scorecard"
  else
    fail "at least one bead has no scorecard"
  fi
fi

# ------------------------------------------------------------- 4. the drift
# The repo's copy of the watchdog is canonical, but the copy the cron job
# runs must be a REAL FILE in ~/.hermes/scripts/ - the cron runner resolves
# the script path and refuses anything that escapes it, so a symlink into
# the repo is rejected. That means the deployed copy can drift, so the gate
# checks it.
step "watchdog drift"
if [ "${MJOLNIR_HOST_CHECKS:-1}" != "1" ]; then
  echo "   skipped: this is not the host that runs the lanes (MJOLNIR_HOST_CHECKS=${MJOLNIR_HOST_CHECKS:-0})"
elif [ -x scripts/sync-watchdog.sh ]; then
  if out=$(./scripts/sync-watchdog.sh --check 2>&1); then
    pass "$out"
  else
    fail "the deployed watchdog differs from MAIN's copy — run ./scripts/sync-watchdog.sh"
    printf '%s\n' "$out" | sed 's/^/        /'
  fi
fi

# --------------------------------------------------------------- 5. the law
step "the law (no reference material in the repo)"
leak=0
if [ -d refs ]; then
  fail "a refs/ directory exists in the repo — reference material must live outside it"
  leak=1
fi
# The original's data files, by their exact names, must never appear.
for f in characterdata.dat itemdata.dat specialdata.dat stage.dat GunBound.gme; do
  if git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
    fail "$f is tracked in git"
    leak=1
  fi
done
if git ls-files 2>/dev/null | grep -qiE "\.(dat|gme|xfs)$"; then
  fail "a tracked file looks like original data (dat/gme/xfs)"
  leak=1
fi
if [ "$leak" -eq 0 ]; then
  pass "no original asset, data file or client is tracked"
fi

# ------------------------------------------------------------------ 5. lint
if [ "$QUICK" -eq 0 ]; then
  step "syntax"
  syntax_fail=0
  while IFS= read -r f; do
    case "$f" in
      *.mjs|*.js) node --check "$f" 2>/dev/null || { echo "        syntax error: $f"; syntax_fail=1; } ;;
    esac
  done < <(git ls-files '*.mjs' '*.js' 2>/dev/null)
  while IFS= read -r f; do
    case "$f" in
      *.py) env -u PYTHONPATH python3 -m py_compile "$f" 2>/dev/null || { echo "        syntax error: $f"; syntax_fail=1; } ;;
    esac
  done < <(git ls-files '*.py' 2>/dev/null)
  if [ "$syntax_fail" -eq 0 ]; then
    pass "every tracked script parses"
  else
    fail "a tracked script does not parse"
  fi
fi

# ----------------------------------------------------------------- verdict
printf '\n'
if [ "$FAILURES" -eq 0 ]; then
  green "══ GATE GREEN ══"
  exit 0
fi
red "══ GATE RED — $FAILURES failure(s) ══"
exit 1
