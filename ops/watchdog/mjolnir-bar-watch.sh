#!/usr/bin/env bash
# mjolnir-bar-watch.sh — tell Kyle when the game ACTUALLY plays like the
# original. The bar is the PLAYTEST, not a scorecard.
#
# THE OLD BAR WAS WRONG. It was "B45, B46, B47, B49 and B50 are all closed"
# — five ticked scorecards. On 2026-12-29 it fired and pointed Kyle at the
# live URL. The URL was serving a 21:30 snapshot from the night before (117
# commits behind), and the game behind it could not be played: the
# battlefield was a flat line, the turn hung forever when the 20-second
# window expired, there was no movement, no weather, no teams, and the
# player list showed absolute delays for everyone.
#
# A ticked scorecard is a CLAIM. A playtest is the proof. The bar is now
# (B78):
#
#   1. the SIMULATION conformance matrix reports ZERO violations
#   2. the BROWSER playtest matrix reports ZERO false propositions
#   3. every gameplay verb was measured true end to end: aim, power, fire,
#      S1/S2/SS, movement, item use, the turn timeout, the team choice and
#      the weather
#   4. both reports were computed against the DEPLOYED build (they are
#      missing, stale, or from a tree whose code is not the deployed tree →
#      refuse)
#   5. the deployed build IS current main, PROVEN by the drift alarm's own
#      check (scripts/health-check.sh) — a stale host can never trigger this
#   6. every gameplay bead is CLOSED
#
# and it fires on the TRANSITION only (the bar becoming met), never on a
# tick. A regression resets the transition, so a re-meet fires again,
# because that is news.
#
# stdout contract (no_agent cron): empty = nothing to say; non-empty = one
# message, delivered verbatim.
set -uo pipefail

REPO="${MJOLNIR_REPO:-$HOME/Development/mjolnir}"
APP_HOME="${MJOLNIR_APP_HOME:-$HOME/.local/share/mjolnir}"
STATE="${MJOLNIR_BAR_STATE:-$HOME/.hermes/state/mjolnir/bar}"
SCORE_DONE="${MJOLNIR_SCORE_DONE:-$HOME/.hermes/scripts/scorecard-done.sh}"
URL="${MJOLNIR_URL:-http://100.95.111.112:8899}"
URL="${URL%/}"
HEALTH="$REPO/scripts/health-check.sh"

# Every gameplay bead. These are the work plan; the playtest is the proof.
# Both must be true.
BEADS=(
  b68-the-battlefield-is-a-level
  b69-the-battlefield-is-drawn-not-a-slab
  b70-the-turn-window-expires-and-the-turn-passes
  b71-you-can-move
  b72-the-weather-happens
  b73-the-room-lets-you-pick-a-team
  b74-the-player-list-is-the-originals-list
  b75-a-shot-that-leaves-the-map-carves-no-crater
  b76-the-battle-hud-has-no-empties-and-no-doubled-labels
  b77-the-aim-control-is-playable
  b78-the-definition-of-done-is-the-playtest
  b79-firing-charges-the-shooters-delay
  b80-the-shot-type-buttons-do-nothing
  b81-the-roster-shows-the-table-hp-not-the-real-hp
  b82-the-turn-timer-never-counts-down
  b83-the-damage-formula-is-not-the-specs
  b84-falling-into-a-crater-does-not-kill
  b85-the-super-shot-has-no-lock
  b86-the-stage-hazards-are-in-the-table-and-not-in-the-game
  b87-the-spawn-slot-tables-y-is-stale
  b88-the-mobiles-are-unreadable
  b89-the-16-character-designs-land-1to1
  b90-the-six-level-themes-paint-the-scene
  b91-the-shot-is-the-servers-a-path-to-play-from-the-right-place
  b92-every-mobile-fires-its-own-animated-projectile
  b93-the-playtest-matrix-covers-the-rosters-projectiles
  b94-the-game-is-a-full-screen
  b95-the-gradient-colours-transition-in-a-loop
  b96-the-character-select-tints-the-background
  b97-the-keyboard-plays-the-game
  b98-the-legs-wheels-treads-and-barrel-are-drawn-in-the-mobiles-own-colours
  b99-the-mobiles-feet-land-on-the-surface
  b100-the-gravity-90-count-the-spec-says-two-the-table-says-three
  b101-the-shot-leaves-the-way-the-barrel-points
  b102-the-ground-tilts-the-shot
  b103-the-mobile-tilts-with-the-ground
  b104-the-scenes-baked-layers-and-their-depth
  b118-the-sunset-dock-scene
  b119-the-moonlit-jungle-scene
  b120-the-glacier-scene
  b121-the-lava-cavern-scene
  b122-the-toxic-swamp-scene
  b123-the-neon-dusk-scene
  b124-the-warden
  b112-the-wardens-rules
  b113-the-matrices-carry-the-new-design
  b114-the-bar-notification-names-what-to-look-at
  b115-the-power-charges-while-you-hold
  b116-the-in-match-keys-are-the-originals
  b117-the-shooting-mode-is-a-setting-you-change-mid-battle
  b125-the-playtest-harness-measures-the-game-not-its-assumptions
  b126-the-battle-huds-controls-do-not-print-on-top-of-the-turn-timer
  b127-the-bars-currency-rule-tolerates-the-bead-bookkeeping
  b129-the-client-knows-which-player-it-is
  b130-the-in-game-menu-covers-the-game-screen
  b131-the-in-game-screen-fills-the-window
  b132-the-mobile-animates-while-it-moves
  b133-the-angle-readout-is-coloured-by-the-optimal-band
  b134-the-character-select-tint-is-the-mobiles-own-accent
  b135-the-levels-carry-the-mocks-animation-particles-and-lighting
  b136-the-in-game-ui-reads-as-icons
  b137-a-real-two-browser-match-proves-the-whole-flow
  b138-the-matrices-carry-a-row-for-each-new-bar
  b139-the-camera-pans-with-the-mouse
  b167-the-levels-are-the-mock-ups-own-code
)

# B114: the range is DERIVED from the watcher's own BEADS list (the first and
# the last bead), never typed — it cannot go stale when a bead is filed.
FIRST_BEAD="${BEADS[0]#b}"
FIRST_BEAD="B${FIRST_BEAD%%-*}"
LAST_BEAD="${BEADS[${#BEADS[@]}-1]#b}"
LAST_BEAD="B${LAST_BEAD%%-*}"
BEAD_RANGE="$FIRST_BEAD–$LAST_BEAD"

# The bar was NOT met. Record the transition (0) only when we could
# actually decide it — a re-meet must fire, because that is news.
mark_unmet() {
  mkdir -p "$STATE" 2>/dev/null || true
  printf '0\n' > "$STATE/met" 2>/dev/null || true
  exit 0
}

cd "$REPO" || exit 0

# ── the deployed build must be current main ───────────────────────────────
if ! git fetch -q origin main 2>/dev/null; then
  exit 0     # cannot tell -> stay silent, never announce a guess
fi
DEPLOYED="$(tr -d '[:space:]' < "$APP_HOME/current/BUILD_SHA" 2>/dev/null || true)"
MAIN="$(git rev-parse origin/main 2>/dev/null || true)"
if [ -z "$DEPLOYED" ] || [ -z "$MAIN" ]; then
  exit 0     # cannot tell -> stay silent, never announce a guess
fi
if [ "$DEPLOYED" != "$MAIN" ]; then
  mark_unmet # the host is stale -> the bar cannot be met
fi

# ── the drift alarm's own check proves the host serves this build ─────────
# health-check.sh is the authority: it checks /health, the static routes,
# the private paths, and the running build's SHA against main. A healthy
# host is SILENT (empty stdout, exit 0). Anything else is a stale/unhealthy
# host and must not be able to trigger the notification.
if [ ! -f "$HEALTH" ]; then
  mark_unmet
fi
HEALTH_OUT="$(MJOLNIR_URL="$URL" MJOLNIR_APP_HOME="$APP_HOME" \
  MJOLNIR_EXPECT_SHA="$DEPLOYED" bash "$HEALTH" 2>&1)"
HEALTH_RC=$?
if [ "$HEALTH_RC" -ne 0 ] || [ -n "$HEALTH_OUT" ]; then
  mark_unmet
fi

# ── the two playtest reports: MAIN's copies, not the working tree's ───────
# The reports are COMMITTED to main — they are the measurement of the
# deployed build, so main is where they live. Reading them from the working
# tree means a checkout parked on a stale branch (or with the files edited
# locally) silently judges the reports stale, and the notification never
# fires even though the bar IS met. That is exactly what happened on
# 2027-01-01: the root checkout sat on a two-day-old branch, so the watcher
# read a report measured against an older tree, called it stale, and stayed
# silent through every tick. Read main's copies, like the scorecards below.
REPORT_DIR="$(mktemp -d "${TMPDIR:-/tmp}/mjolnir-bar-reports.XXXXXX")" || exit 0
trap 'rm -rf "$REPORT_DIR"' EXIT
CONF="$REPORT_DIR/conformance.json"
CONF_MD="$REPORT_DIR/conformance-matrix.md"
PLAY="$REPORT_DIR/playtest.json"
PLAY_MD="$REPORT_DIR/playtest-matrix.md"
for f in conformance.json conformance-matrix.md playtest.json playtest-matrix.md; do
  git show "origin/main:docs/playtest/$f" >"$REPORT_DIR/$f" 2>/dev/null \
    || mark_unmet     # no committed report on main -> the bar cannot be met
done

# Validate the machine contracts AND the rendered matrices they summarise.
# The matrix is the authority (B78.1 / B78.2): a JSON that claims zero while
# a matrix row is VIOLATION / FALSE is a disagreement, not a proof.
REPORT="$(python3 - "$CONF" "$CONF_MD" "$PLAY" "$PLAY_MD" <<'PY'
import json, re, sys

conf_json, conf_md, play_json, play_md = sys.argv[1:5]

def fail(msg):
    sys.stderr.write("report check failed: " + msg + "\n")
    sys.exit(1)

try:
    with open(conf_json) as fh:
        c = json.load(fh)
    with open(play_json) as fh:
        p = json.load(fh)
    cm = open(conf_md).read()
    pm = open(play_md).read()
except Exception as err:
    fail(str(err))

for k in ("sha", "cells", "pass", "violations", "notEstablished"):
    if k not in c:
        fail("conformance.json is missing " + k)
csha = str(c["sha"])
if not re.fullmatch(r"[0-9a-f]{40}", csha):
    fail("conformance.json has no 40-hex sha")
try:
    c_cells, c_pass, c_vio, c_ne = (int(c["cells"]), int(c["pass"]),
                                    int(c["violations"]), int(c["notEstablished"]))
except Exception:
    fail("conformance.json counts are not integers")
if c_cells <= 0 or c_cells != c_pass + c_vio + c_ne:
    fail("conformance.json counts are inconsistent")
if c_vio != 0:
    fail("conformance matrix reports " + str(c_vio) + " VIOLATION cells")

def num(text, pattern, what):
    m = re.search(pattern, text, re.M)
    if not m:
        fail("conformance-matrix.md has no " + what)
    return int(m.group(1))

if num(cm, r"^- cells: \*\*(\d+)\*\*", "cell count") != c_cells:
    fail("conformance-matrix.md cell count disagrees with conformance.json")
if num(cm, r"^- PASS: \*\*(\d+)\*\*", "PASS count") != c_pass:
    fail("conformance-matrix.md PASS count disagrees with conformance.json")
if num(cm, r"^- VIOLATION: \*\*(\d+)\*\*", "VIOLATION count") != 0:
    fail("conformance-matrix.md reports VIOLATION cells")
if num(cm, r"^- NOT ESTABLISHED: \*\*(\d+)\*\*", "NOT ESTABLISHED count") != c_ne:
    fail("conformance-matrix.md NOT ESTABLISHED count disagrees with conformance.json")
if re.search(r"^\|.*\|\s*VIOLATION\s*\|\s*$", cm, re.M):
    fail("conformance-matrix.md contains a VIOLATION cell row")

for k in ("sha", "propositions", "true", "false", "notEstablished", "verbs"):
    if k not in p:
        fail("playtest.json is missing " + k)
psha = str(p["sha"])
if not re.fullmatch(r"[0-9a-f]{40}", psha):
    fail("playtest.json has no 40-hex sha")
try:
    p_props, p_true, p_false, p_ne = (int(p["propositions"]), int(p["true"]),
                                      int(p["false"]), int(p["notEstablished"]))
except Exception:
    fail("playtest.json counts are not integers")
if p_props <= 0 or p_props != p_true + p_false + p_ne:
    fail("playtest.json counts are inconsistent")
if p_false != 0:
    fail("browser playtest matrix reports " + str(p_false) + " FALSE propositions")

if num(pm, r"^- Propositions: (\d+)", "proposition count") != p_props:
    fail("playtest-matrix.md proposition count disagrees with playtest.json")
m = re.search(r"^- TRUE: (\d+) \| FALSE: (\d+) \| NOT ESTABLISHED: (\d+)", pm, re.M)
if not m:
    fail("playtest-matrix.md has no TRUE/FALSE summary")
if int(m.group(1)) != p_true or int(m.group(2)) != 0 or int(m.group(3)) != p_ne:
    fail("playtest-matrix.md summary disagrees with playtest.json or reports FALSE")
if re.search(r"\|\s*\*\*FALSE\*\*\s*\|", pm):
    fail("playtest-matrix.md contains a FALSE proposition row")
mc = re.search(r"^- Commit: `([0-9a-f]{40})`", pm, re.M)
if not mc or mc.group(1) != psha:
    fail("playtest-matrix.md commit disagrees with playtest.json")
me = re.search(r"^- Browser: ([A-Za-z0-9_.-]+)", pm, re.M)
if not me:
    fail("playtest-matrix.md does not name the browser that played")
engine = me.group(1)

# Every gameplay verb must exist and be measured true end to end (B78.3).
REQUIRED_VERBS = (
    "aim", "power", "fire", "S1", "S2", "SS", "movement", "item use",
    "turn timeout passes on its own", "team choice", "weather",
)
verbs = p.get("verbs")
if not isinstance(verbs, dict):
    fail("playtest.json has no verbs measurement")
for verb in REQUIRED_VERBS:
    if verbs.get(verb) is not True:
        fail("gameplay verb is not true: " + verb)

sys.stdout.write("|".join([
    csha, psha, str(c_cells), str(c_pass), str(c_vio), str(c_ne),
    str(p_props), str(p_true), str(p_false), str(p_ne), engine,
]))
PY
)" || mark_unmet

IFS='|' read -r CSHA PSHA CCELLS CPASS CVIO CNE PPROPS PTRUE PFALSE PNE ENGINE <<<"$REPORT"
if [ -z "${CSHA:-}" ] || [ -z "${PSHA:-}" ]; then
  mark_unmet
fi

# A report is current when it was computed against the deployed tree. The
# report's sha is HEAD when the harness ran; committing the report itself
# advances HEAD without changing the code the report measured, so that
# commit is tolerated. Any other difference — or an unknown/older sha —
# means the report is STALE and the bar is not met.
#
# B127: the BEAD BOOKKEEPING is tolerated too, because it cannot change a
# measurement — and because it is the LAST step of closing a bead. A bead's
# scorecard records its merge sha in a commit made AFTER the reports were
# measured, so a rule that tolerated only docs/playtest made the bar
# STRUCTURALLY UNFIREABLE: every bead closure staled the reports, and the
# two reports could never be current at the same time as a closed bead.
# Measured 2026-12-31: the reports were at eebba4a9/c7e9089 and the
# deployed build at 89af635, and the ONLY difference was B114's scorecard
# recording its merge sha — three lines of markdown.
#
# The tolerated paths are exactly the ones neither generator reads:
#   docs/playtest/  the reports themselves
#   queue/          the bead briefs and their scorecards
#   docs/PLAN.md    the bead index
#   progress.txt    the lanes' progress log
#   ops/            the loop's own machinery (the watchdogs, the local CI)
# tests/browser/playtest_matrix.py reads the running game and
# scripts/conformance-report.mjs reads docs/thors-hammer-1to1/spec.md and
# docs/thors-hammer-1to1/tables/. Nothing else. So a change to the game,
# the spec, the tables, a probe or a generator still stales the report, and
# the rule still FAILS CLOSED on an unknown path.
report_current() {
  local rsha="$1"
  [ -n "$rsha" ] || return 1
  [ "$rsha" = "$DEPLOYED" ] && return 0
  git cat-file -e "${rsha}^{commit}" 2>/dev/null || return 1
  git merge-base --is-ancestor "$rsha" "$DEPLOYED" 2>/dev/null || return 1
  git diff --quiet "$rsha" "$DEPLOYED" -- . \
    ':(exclude)docs/playtest' \
    ':(exclude)queue' \
    ':(exclude)docs/PLAN.md' \
    ':(exclude)progress.txt' \
    ':(exclude)ops' 2>/dev/null
}
report_current "$CSHA" || mark_unmet
report_current "$PSHA" || mark_unmet

# ── B114: the notification names what to look at, from the reports' rows ──
# Fail closed: the design and shooting-control rows must be measured TRUE in
# the reports, so the notification can never claim a measurement the reports
# do not carry.
DESIGN="$(python3 - "$CONF_MD" "$PLAY_MD" <<'PYDESIGN'
import re, sys
conf_md, play_md = sys.argv[1:3]
cm = open(conf_md, encoding="utf-8").read()
pm = open(play_md, encoding="utf-8").read()

def die(msg):
    sys.stderr.write("design row missing: " + msg + "\n")
    sys.exit(1)

rows = {}
for line in pm.splitlines():
    m = re.match(r"\|\s*(P\d+)\s*\|\s*(.*?)\s*\|\s*\*\*(TRUE|FALSE|NOT ESTABLISHED)\*\*\s*\|", line)
    if m:
        rows[m.group(1)] = (m.group(2), m.group(3))

required = {
    "P33": ["tilted", "tilted world angle", "slope"],
    "P34": ["Warden", "beam", "hole", "own team"],
    "P35": ["Sunset dock"],
    "P36": ["Moonlit jungle"],
    "P37": ["Glacier"],
    "P38": ["Lava cavern"],
    "P39": ["Toxic swamp"],
    "P40": ["Neon dusk"],
    "P41": ["power charges", "held", "release fires"],
    "P42": ["charge", "known power"],
    "P43": ["Slice"],
    "P44": ["Sniper"],
    "P45": ["Dragshot"],
    "P46": ["two-browser match", "whole flow"],
    "P47": ["walk", "leg", "tread", "wheel", "identical"],
    "P48": ["pause", "settings", "opaque", "HUD", "overlap"],
    "P49": ["fills the window", "1024×768", "1920×1080", "HUD frame", "canvas backing store"],
    "P50": ["angle readout", "accent.heal", "accent.danger", "legible"],
    "P51": ["character-select", "accent", "16", "distinct", "rendered backdrop pixel"],
    "P52": ["six level scenes", "parallax", "backgrounds move", "pixels"],
    "P53": ["six level scenes", "particles", "lighting", "mockup", "Reduce motion"],
    "P54": ["icons", "accessible names", "key-hint", "power gauge", "scale marks"],
    "P55": ["join state", "you tag", "off-turn", "inert"],
}
for pid, terms in required.items():
    if pid not in rows:
        die(pid + " is not in the playtest matrix")
    prop, verdict = rows[pid]
    if verdict != "TRUE":
        die(pid + " is " + verdict)
    for term in terms:
        if term.lower() not in prop.lower():
            die(pid + " does not name " + term)

for term in ("ground tilt", "Warden", "the shooting modes", "the in-match keys"):
    if term.lower() not in cm.lower():
        die("conformance matrix does not carry " + term)
for term in ("fire=Space", "angleUp=ArrowUp", "moveLeft=ArrowLeft", "item1=F1", "item6=F6", "pause=Escape"):
    if term not in cm:
        die("conformance matrix does not carry key " + term)
for term in (
    "Interface — the angle readout's band colour (B133)",
    "Interface — the character-select tint (B134)",
    "Interface — the battle frame's geometry (B131)",
    "accent.heal",
    "accent.danger",
    "0.75",
    "contain fit",
    "backing store",
):
    if term.lower() not in cm.lower():
        die("conformance matrix does not carry " + term)

scene_map = {
    "P35": "sunset dock", "P36": "moonlit jungle", "P37": "glacier",
    "P38": "lava cavern", "P39": "toxic swamp", "P40": "neon dusk",
}
scene_names = []
for pid, name in scene_map.items():
    prop = rows[pid][0]
    if name not in prop.lower():
        die(pid + " does not name " + name)
    scene_names.append(name)

print("**What to look at in the deployed build:**")
print("")
print("- **The six level scenes** — " + ", ".join(scene_names) + ": each is measured in the real browser (playtest matrix P35–P40) and the six themes are carried by the conformance matrix.")
print("- **The ground tilt** — a mobile stands tilted on the slope it stands on, and its shot leaves at the tilted angle (playtest matrix P33; the ground-tilt cells in the conformance matrix).")
print("- **The Warden** — the satellite is in the battle; a hit fires the beam, the beam digs a hole, and the beam lands on the shooter's own team (playtest matrix P34; the Warden family in the conformance matrix).")
print("- **The shooting controls** — the power charges while the shot key is held and the release fires at the power shown; the three modes are Slice (charge), Sniper (centre on the grey slider mark, still charging) and Dragshot (drag, release fires); the original's keys are Space to charge and shoot, ↑/↓ adjust the angle, ←/→ face and move, F1–F6 use the six items, and Esc opens the option menu (playtest matrix P41–P45; the shooting-control cells in the conformance matrix).")
print("- **The new interface** — the walk animation (P47), the in-game menu covering the game screen (P48), the in-game screen filling the window (P49), the angle readout coloured by the true-angle band (P50), the character-select tinted by the mobile's own accent (P51), the icon HUD and power gauge (P54), and the client that knows which player it is (P55) — playtest matrix P47–P55; the band-colour, tint and frame-geometry families in the conformance matrix.")
print("- **The level scenes' motion and light** — the six scenes' parallax / animated backgrounds moving (P52), their particles and lighting (P53), and Reduce motion freezing both — playtest matrix P52–P53.")
print("- **The two-browser match** — two clients in one room play the whole flow with real input to a result (playtest matrix P46).")
PYDESIGN
)" || mark_unmet

# ── every gameplay bead closed ─────────────────────────────────────────────
# The scorecard snapshot is a PRIVATE temp file per invocation: two watchers
# can run at once (every lane's gate runs the test suite), and a shared
# /tmp/mjolnir-bar-card let one process's scorecard overwrite another's
# between the git show and the check — a random red gate for whatever lane
# happened to line up.
BAR_CARD="$(mktemp "${TMPDIR:-/tmp}/mjolnir-bar-card.XXXXXX")" || exit 0
trap 'rm -f "$BAR_CARD"; rm -rf "$REPORT_DIR"' EXIT
for bead in "${BEADS[@]}"; do
  card="queue/scorecards/${bead}-scorecard.md"
  if ! git show "origin/main:$card" >"$BAR_CARD" 2>/dev/null; then
    mark_unmet
  fi
  if ! "$SCORE_DONE" <"$BAR_CARD" >/dev/null 2>&1; then
    mark_unmet
  fi
done

# ── fire on the TRANSITION only ───────────────────────────────────────────
mkdir -p "$STATE" 2>/dev/null || exit 0
PREV="$(cat "$STATE/met" 2>/dev/null || echo unknown)"
if [ "$PREV" = "1" ]; then
  exit 0     # already reported -- silence, by design
fi
printf '1\n' > "$STATE/met" 2>/dev/null || exit 0

SHORT="$(echo "$DEPLOYED" | cut -c1-7)"
cat <<REPORT
**Mjölnir plays like the original now.** Not "the scorecards are ticked" —
the playtest says so.

What was played, and by what:

- the **simulation conformance matrix** (\`docs/playtest/conformance-matrix.md\`):
  $CCELLS cells, **0 violations**, computed by \`scripts/conformance-report.mjs\`
  against the deployed tree
- the **browser playtest matrix** (\`docs/playtest/playtest-matrix.md\`):
  $PPROPS propositions, **0 false**, played in headless $ENGINE at 1280x720
  by \`tests/browser/playtest_matrix.py\` against the deployed tree
- every gameplay verb was measured true end to end: aim, power, fire, S1, S2,
  SS, movement, item use, the turn timeout passing on its own, the team
  choice and the weather
- every gameplay bead is closed ($BEAD_RANGE)
- the drift alarm (\`scripts/health-check.sh\`) proved the host at $URL is
  serving build \`$DEPLOYED\`, which is current \`main\`

$DESIGN

**Live:** $URL/  (build \`$SHORT\`)
**Deployed sha:** \`$DEPLOYED\`

Have a look and tell me what to push on next.
REPORT