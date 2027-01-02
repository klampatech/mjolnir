#!/usr/bin/env bash
# mjolnir-lane-health.sh — IS THE Mjölnir LOOP MOVING?
#
# WHY THIS EXISTS. Each lane watchdog can only see ITSELF. Every one of them
# can be perfectly healthy while the LOOP is stuck, and on 2027-01-02 the
# infra lane rotated its session every two minutes for nine hours, never
# delivered a prompt, and NOTHING said so: the watchdog was running, the log
# was growing, the pane was alive, the cron was firing, and no lane escalated.
# A watchdog that only knows its own state cannot see that.
#
# So this one looks at all three lanes AT ONCE, and at the loop as a whole.
# It is deliberately OBSERVATIONAL: it never rotates an agent, never prompts,
# never touches a lane's state. It reads the logs and the queue and says what
# it finds. A watchdog that "fixed" things would be a second thing to go
# wrong.
#
# WHAT IT CALLS A PROBLEM (per lane):
#   DEAD                the lane's watchdog stopped logging (DEAD_MIN)
#   LIVELOCK            >= ROT_LIMIT session rotations and NO prompt delivered
#                       in the whole lookback window. This is the shape of the
#                       2027-01-02 stall, and no existing check sees it.
#   STALLED             status=working with a frozen session (the watchdog's
#                       own stall rule), or status=idle past that bound while
#                       a runnable bead waits
#   BLOCKED-UNLANDABLE  waiting on a bead that has NO brief on main — no lane
#                       can ever pick it up, so the wait never ends
#
# WHAT IT DOES NOT CALL A PROBLEM:
#   EMPTY               every bead's scorecard is terminal — the lane is DONE
#   BLOCKED             waiting on another lane's real, in-flight bead
#   OK                  prompting and working
#
# AND, for the loop as a whole:
#   NO-PROGRESS         no bead has closed for PROGRESS_STALL_H hours while a
#                       RUNNABLE bead sits open. Runnable is the load-bearing
#                       word: if every open bead waits on another, the loop is
#                       waiting, not stuck, and this stays quiet.
#
# stdout contract (no_agent cron): empty = nothing to say; non-empty = the
# message, delivered verbatim. It speaks on the TRANSITION (a lane's state
# changed) and re-arms every REANNOUNCE_H hours while a problem persists, so
# a stuck lane is never forgotten and a healthy one is never nagged.
#
# Env knobs (all optional):
#   MJOLNIR_REPO, MJOLNIR_LANE_STATE, MJOLNIR_HEALTH_STATE, MJOLNIR_LANES,
#   MJOLNIR_BRIEF_REF, MJOLNIR_HEALTH_LOOKBACK_MIN, MJOLNIR_HEALTH_STALL_SEC,
#   MJOLNIR_HEALTH_DEAD_MIN, MJOLNIR_HEALTH_ROT_LIMIT,
#   MJOLNIR_HEALTH_PROGRESS_STALL_H, MJOLNIR_HEALTH_REANNOUNCE_H
set -uo pipefail
export LC_ALL=C
export PATH="/home/kyle/.local/bin:/home/kyle/go/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

REPO="${MJOLNIR_REPO:-$HOME/Development/mjolnir}"
STATE_ROOT="${MJOLNIR_LANE_STATE:-$HOME/.hermes/state}"
HEALTH_STATE="${MJOLNIR_HEALTH_STATE:-$STATE_ROOT/mjolnir/lane-health}"
LANES="${MJOLNIR_LANES:-logic art infra}"
BRIEF_REF="${MJOLNIR_BRIEF_REF:-origin/main}"
LOOKBACK_MIN="${MJOLNIR_HEALTH_LOOKBACK_MIN:-45}"
STALL_SEC="${MJOLNIR_HEALTH_STALL_SEC:-1500}"
DEAD_MIN="${MJOLNIR_HEALTH_DEAD_MIN:-15}"
ROT_LIMIT="${MJOLNIR_HEALTH_ROT_LIMIT:-3}"
PROGRESS_STALL_H="${MJOLNIR_HEALTH_PROGRESS_STALL_H:-6}"
REANNOUNCE_H="${MJOLNIR_HEALTH_REANNOUNCE_H:-6}"
MAX_LINES="${MJOLNIR_HEALTH_MAX_LINES:-4000}"

if [ ! -d "$REPO" ]; then
  printf 'mjolnir lane health: the repo is not there (%s) — the lanes cannot be checked and nobody would know.\n' "$REPO"
  exit 1
fi
cd "$REPO" || exit 1
git fetch -q origin "+refs/heads/main:refs/remotes/origin/main" 2>/dev/null || git fetch -q origin 2>/dev/null || true
mkdir -p "$HEALTH_STATE" 2>/dev/null || exit 1

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

now_epoch() { date +%s; }
now_stamp() { date +"%Y-%m-%dT%H:%M:%S%z"; }

# ---------------------------------------------------------------- the queue
# The queue is read from the canonical ref (main), never from a lane's
# working tree: the deployed cron must see the queue as MERGED.
briefs="$(git ls-tree -r --name-only "$BRIEF_REF" queue/ 2>/dev/null | grep -E '^queue/b[0-9].*\.md$' | sort)"
git show "$BRIEF_REF:ops/watchdog/scorecard-done.sh" >"$TMP/scorecard-done.sh" 2>/dev/null || : >"$TMP/scorecard-done.sh"

declare -A BEAD_LANE BEAD_DEPS BEAD_TERMINAL
for brief in $briefs; do
  slug="${brief#queue/}"; slug="${slug%.md}"
  text="$(git show "$BRIEF_REF:$brief" 2>/dev/null)"
  [ -n "$text" ] || continue
  head_line="$(printf '%s\n' "$text" | grep -m1 '^\*\*Lane:\*\*')"
  bead="$(printf '%s\n' "$text" | sed -n 's/^# *\(B[0-9]*\).*/\1/p' | head -1)"
  [ -n "$bead" ] || continue
  lane="$(printf '%s\n' "$head_line" | sed -n 's/^\*\*Lane:\*\* *\([A-Za-z0-9_-]*\).*/\1/p')"
  deps="$(printf '%s\n' "$head_line" | sed -n 's/.*\*\*Depends on:\*\* *//p' | tr ',' ' ' \
          | grep -oE 'B[0-9]+' | sort -u | tr '\n' ' ')"
  BEAD_LANE["$bead"]="$lane"
  BEAD_DEPS["$bead"]="$deps"
  eval "BEAD_BRIEF_$bead=1"
  # terminal? the SAME predicate the lane picker uses
  sc="queue/scorecards/${slug}-scorecard.md"
  if git show "$BRIEF_REF:$sc" >"$TMP/sc.md" 2>/dev/null && [ -s "$TMP/sc.md" ]; then
    if bash "$TMP/scorecard-done.sh" <"$TMP/sc.md" 2>/dev/null; then
      BEAD_TERMINAL["$bead"]=1
    else
      BEAD_TERMINAL["$bead"]=0
    fi
  else
    BEAD_TERMINAL["$bead"]=0
  fi
done

# The planned bead set, from the plan on the same ref. A dependency that has a
# PLAN row but no BRIEF was never FILED (B161's shape); a dependency with
# neither does not exist at all. Both are unlandable, and they are reported
# differently because they are fixed differently.
declare -A PLAN_BEAD
while read -r _pb; do
  [ -n "$_pb" ] && PLAN_BEAD["$_pb"]=1
done < <(git show "$BRIEF_REF:docs/PLAN.md" 2>/dev/null | grep -oE '^\| B[0-9]+ \|' | grep -oE 'B[0-9]+' | sort -u)

bead_is_terminal() { [ "${BEAD_TERMINAL[$1]:-0}" = "1" ]; }
bead_has_brief() { local v="BEAD_BRIEF_$1"; [ -n "${!v:-}" ]; }
bead_in_plan() { [ -n "${PLAN_BEAD[$1]:-}" ]; }

# A bead is RUNNABLE when it is open and every dependency it waits on is
# done. This is the watchdog's own rule, re-stated: a bead whose deps are
# unmet cannot be picked up, so its presence proves nothing about progress.
runnable_beads() {
  local b d ok
  for b in "${!BEAD_LANE[@]}"; do
    [ "${BEAD_TERMINAL[$b]:-0}" = "1" ] && continue
    ok=1
    for d in ${BEAD_DEPS[$b]:-}; do
      bead_is_terminal "$d" || { ok=0; break; }
    done
    [ "$ok" = "1" ] && printf '%s\n' "$b"
  done
}

open_bead_count=0; closed_bead_count=0
for b in "${!BEAD_LANE[@]}"; do
  if bead_is_terminal "$b"; then closed_bead_count=$((closed_bead_count + 1)); else open_bead_count=$((open_bead_count + 1)); fi
done
runnable_list="$(runnable_beads | sort | tr '\n' ' ')"
runnable_count="$(printf '%s' "$runnable_list" | wc -w | tr -d ' ')"

# ------------------------------------------------------- the per-lane read
read_lane() {
  local lane="$1"
  local dir="$STATE_ROOT/mjolnir-$lane"
  local log="$dir/watchdog.log"
  LANE_STATUS="OK"; LANE_DETAIL=""; LANE_ALERT=0; LANE_BEAD=""
  LANE_ROTS=0; LANE_PROMPTS=0; LANE_DEPS=""; LANE_MISSING=""
  LANE_LOG_AGE=0; LANE_WSTATE=""; LANE_ACTION=""; LANE_SESS_AGE=0
  LANE_ROT_REASONS=""

  [ -f "$dir/last_bead" ] && LANE_BEAD="$(head -1 "$dir/last_bead" 2>/dev/null)"

  if [ ! -f "$log" ]; then
    LANE_STATUS="DEAD"; LANE_ALERT=1
    LANE_DETAIL="its watchdog has never written a log"
    return
  fi

  # The tail is enough: every window we care about lives in the last few
  # thousand lines. Reading the whole log each tick is what makes a watchdog
  # slow, and slow watchdogs are the ones that miss.
  local -a tail_lines=()
  mapfile -t tail_lines < <(tail -n "$MAX_LINES" "$log" 2>/dev/null)
  if [ "${#tail_lines[@]}" -eq 0 ]; then
    LANE_STATUS="DEAD"; LANE_ALERT=1
    LANE_DETAIL="its watchdog log holds no decisions"
    return
  fi

  # One epoch conversion per DISTINCT timestamp, not per line.
  local -A TS_EPOCH=()
  local ts line e
  for line in "${tail_lines[@]}"; do
    ts="${line:0:25}"
    [ -n "${TS_EPOCH[$ts]:-}" ] && continue
    TS_EPOCH["$ts"]="$(date -d "$ts" +%s 2>/dev/null || echo -1)"
  done

  local cutoff=$(( $(now_epoch) - LOOKBACK_MIN * 60 ))
  local decision_line="" n_rot=0 n_prompt=0
  local rot_tokens="" last_epoch=0
  local -A ROT_REASONS=()
  for line in "${tail_lines[@]}"; do
    ts="${line:0:25}"
    e="${TS_EPOCH[$ts]:--1}"
    [ "$e" -ge 0 ] || continue
    if [ "$e" -gt "$last_epoch" ]; then
      last_epoch="$e"
      case "$line" in
        *"decision: status="*) decision_line="$line" ;;
      esac
    fi
    if [ "$e" -ge "$cutoff" ]; then
      case "$line" in
        *"action=rotating"*)
          n_rot=$((n_rot + 1))
          # The REASON is the rotation's own parenthetical:
          #   action=rotating the lane's session (prompt bloat (284364 tokens))
          #   action=rotating the lane's session (model route pool-a -> macmini)
          # The token also appears on the decision line that CAUSED it
          # ("decision: the prompt is N tokens (ceiling 250000)"), so read
          # both: the parenthetical first, the decision line as a fallback.
          case "$line" in
            *"prompt bloat ("*" tokens)"*)
              rot_tokens="$(printf '%s\n' "$line" | sed -n 's/.*prompt bloat (\([0-9][0-9]*\) tokens).*/\1/p')"
              ROT_REASONS["bloat:$rot_tokens"]=1
              ;;
            *"model route"*) ROT_REASONS["route"]=1 ;;
            *) ROT_REASONS["rotation"]=1 ;;
          esac
          ;;
        *"action=prompt delivered"*) n_prompt=$((n_prompt + 1)) ;;
        *"the prompt is "*" tokens"*)
          case "$line" in
            *"prompt bloat ("*" tokens)"*) ;;
            *) rot_tokens="$(printf '%s\n' "$line" | sed -n 's/.*the prompt is \([0-9][0-9]*\) tokens.*/\1/p')"
               [ -n "$rot_tokens" ] && ROT_REASONS["bloat:$rot_tokens"]=1 ;;
          esac
          ;;
      esac
    fi
  done
  LANE_ROTS="$n_rot"; LANE_PROMPTS="$n_prompt"

  # The reasons, in a FIXED order (bloat, then route, then a bare rotation)
  # and joined with ", " — an assoc array iterates in no particular order,
  # so an unordered list would make the same state read differently from
  # one tick to the next.
  local -a reasons=()
  for r in "${!ROT_REASONS[@]}"; do
    case "$r" in
      bloat:*) reasons+=("prompt bloat (${r#bloat:} tokens)") ;;
    esac
  done
  [ -n "${ROT_REASONS[route]:-}" ] && reasons+=("a model route change")
  [ -n "${ROT_REASONS[rotation]:-}" ] && reasons+=("a session rotation")
  reason_count="${#reasons[@]}"
  reason_list="$(printf '%s, ' "${reasons[@]}" 2>/dev/null | sed 's/, $//')"
  if [ "$reason_count" = "1" ]; then
    LANE_ROT_REASONS="every time for the same reason: $reason_list"
  elif [ "$reason_count" -gt 1 ]; then
    LANE_ROT_REASONS="for these reasons: $reason_list"
  else
    LANE_ROT_REASONS=""
  fi

  if [ "$last_epoch" -gt 0 ]; then
    LANE_LOG_AGE=$(( $(now_epoch) - last_epoch ))
  fi
  if [ "$LANE_LOG_AGE" -gt $(( DEAD_MIN * 60 )) ]; then
    LANE_STATUS="DEAD"; LANE_ALERT=1
    LANE_DETAIL="its watchdog stopped logging $(( LANE_LOG_AGE / 60 )) min ago"
    return
  fi

  LANE_WSTATE="$(printf '%s\n' "$decision_line" | sed -n 's/.*decision: status=\([a-zA-Z-]*\).*/\1/p')"
  LANE_ACTION="$(printf '%s\n' "$decision_line" | sed -n 's/.*action=\([a-zA-Z-]*\).*/\1/p')"
  LANE_SESS_AGE="$(printf '%s\n' "$decision_line" | sed -n 's/.*age=\([0-9][0-9]*\)s.*/\1/p')"
  [ -n "$LANE_SESS_AGE" ] || LANE_SESS_AGE=0

  # LIVELOCK: the shape of the 2027-01-02 stall. The lane keeps rotating and
  # never once delivers a prompt. Rotations alone are NOT proof — a lane that
  # rotates at a bead boundary and then prompts is working.
  if [ "$n_rot" -ge "$ROT_LIMIT" ] && [ "$n_prompt" -eq 0 ]; then
    LANE_STATUS="LIVELOCK"; LANE_ALERT=1
    LANE_DETAIL="it rotated its session $n_rot times in the last $LOOKBACK_MIN min and delivered no prompt at all"
    [ -n "$LANE_ROT_REASONS" ] && LANE_DETAIL="$LANE_DETAIL — $LANE_ROT_REASONS"
    return
  fi

  # BLOCKED / BLOCKED-UNLANDABLE: the lane is waiting on another bead. The
  # waiting is healthy; waiting on a bead with NO BRIEF is not, because no
  # lane can ever pick it up.
  if [ "$LANE_ACTION" = "queue-blocked" ]; then
    deps="$(printf '%s\n' "${tail_lines[@]}" | grep 'held: bead ' | tail -1 \
            | sed -n 's/.*is waiting on *//p' | grep -oE 'B[0-9]+' | sort -u | tr '\n' ' ')"
    LANE_DEPS="$deps"
    missing=""
    for d in $deps; do
      bead_has_brief "$d" || missing="$missing $d"
    done
    deps_clean="$(printf '%s' "$deps" | sed 's/ *$//')"
    if [ -n "$missing" ]; then
      missing_clean="$(printf '%s' "$missing" | sed 's/^ *//;s/ *$//')"
      unfiled=""
      for d in $missing; do
        bead_in_plan "$d" && unfiled="$unfiled $d"
      done
      unfiled_clean="$(printf '%s' "$unfiled" | sed 's/^ *//;s/ *$//')"
      LANE_ALERT=1
      LANE_MISSING="$missing_clean"
      if [ -n "$unfiled_clean" ]; then
        LANE_STATUS="BLOCKED-NOT-FILED"
        LANE_DETAIL="it waits on $deps_clean, and $unfiled_clean is in the plan but has NO BRIEF on $BRIEF_REF — it was never filed, so no lane can pick it up"
      else
        LANE_STATUS="BLOCKED-UNLANDABLE"
        LANE_DETAIL="it waits on $deps_clean, and $missing_clean does not exist on $BRIEF_REF — no lane can pick it up"
      fi
    else
      LANE_STATUS="BLOCKED"
      LANE_DETAIL="it waits on $deps_clean, which is real work in flight"
    fi
    return
  fi

  # EMPTY: the lane has nothing left to do. That is SUCCESS, not a problem.
  if [ "$LANE_ACTION" = "queue-empty" ]; then
    LANE_STATUS="EMPTY"
    LANE_DETAIL="every $lane bead's scorecard is terminal — the lane is done"
    return
  fi

  # STALLED: the agent is wedged. status=working with a frozen session is the
  # watchdog's own stall rule; status=idle past the same bound while a
  # runnable bead waits is the same disease seen from the outside.
  if [ "$LANE_WSTATE" = "working" ] && [ "$LANE_SESS_AGE" -gt "$STALL_SEC" ]; then
    LANE_STATUS="STALLED"; LANE_ALERT=1
    LANE_DETAIL="its agent has been working with a frozen session for $(( LANE_SESS_AGE / 60 )) min"
    return
  fi
  if [ "$LANE_WSTATE" = "idle" ] && [ "$LANE_SESS_AGE" -gt "$STALL_SEC" ] && [ "$runnable_count" -gt 0 ]; then
    LANE_STATUS="STALLED"; LANE_ALERT=1
    LANE_DETAIL="its agent has been idle for $(( LANE_SESS_AGE / 60 )) min while a runnable bead waits"
    return
  fi

  LANE_DETAIL="it last acted $(( LANE_LOG_AGE / 60 )) min ago"
  return
}

# ------------------------------------------------------------------ the run
STATE_FILE="$HEALTH_STATE/state.txt"
declare -A prev_status prev_spoken
if [ -f "$STATE_FILE" ]; then
  while IFS='|' read -r k v; do
    case "$k" in
      status_*) prev_status["${k#status_}"]="$v" ;;
      spoken_*) prev_spoken["${k#spoken_}"]="$v" ;;
    esac
  done <"$STATE_FILE"
fi

now="$(now_epoch)"
first_run=0
[ -f "$STATE_FILE" ] || first_run=1

declare -A lane_status lane_detail lane_alert lane_bead
alert_count=0
for lane in $LANES; do
  read_lane "$lane"
  lane_status["$lane"]="$LANE_STATUS"
  lane_detail["$lane"]="$LANE_DETAIL"
  lane_alert["$lane"]="$LANE_ALERT"
  lane_bead["$lane"]="$LANE_BEAD"
  [ "$LANE_ALERT" = "1" ] && alert_count=$((alert_count + 1))
done

# NO-PROGRESS: no bead closed for PROGRESS_STALL_H hours while a RUNNABLE
# bead waits. If every open bead is blocked on another, the loop is waiting,
# not stuck, and this must stay quiet.
last_closed="$(git log -1 --format=%ct "$BRIEF_REF" -- queue/scorecards/ 2>/dev/null)"
no_progress=0
progress_hours=0
if [ -n "$last_closed" ] && [ "$runnable_count" -gt 0 ]; then
  progress_hours=$(( (now - last_closed) / 3600 ))
  [ "$progress_hours" -ge "$PROGRESS_STALL_H" ] && no_progress=1
fi

# Speak on the TRANSITION, and re-arm for a problem that persists.
speak=0
[ "$first_run" = "1" ] && speak=1
for lane in $LANES; do
  if [ "${prev_status[$lane]:-}" != "${lane_status[$lane]:-}" ]; then speak=1; fi
  if [ "${lane_alert[$lane]:-}" = "1" ]; then
    spoken="${prev_spoken[$lane]:-0}"
    [ $(( now - spoken )) -ge $(( REANNOUNCE_H * 3600 )) ] && speak=1
  fi
done
prev_np=0
if [ -f "$HEALTH_STATE/no_progress" ]; then prev_np="$(cat "$HEALTH_STATE/no_progress" 2>/dev/null || echo 0)"; fi
if [ "$no_progress" != "$prev_np" ]; then speak=1; fi

# Remember the state, always — even when silent, so the next tick knows.
{
  for lane in $LANES; do
    printf 'status_%s|%s\n' "$lane" "${lane_status[$lane]:-}"
    if [ "${lane_alert[$lane]:-}" = "1" ]; then
      printf 'spoken_%s|%s\n' "$lane" "$now"
    else
      printf 'spoken_%s|%s\n' "$lane" "${prev_spoken[$lane]:-0}"
    fi
  done
} >"$STATE_FILE.tmp"
mv -f "$STATE_FILE.tmp" "$STATE_FILE"
printf '%s' "$no_progress" >"$HEALTH_STATE/no_progress"

[ "$speak" = "1" ] || exit 0

# ---------------------------------------------------------------- the report
label_for() {
  case "$1" in
    OK) echo "working" ;;
    EMPTY) echo "done" ;;
    BLOCKED) echo "waiting on another lane" ;;
    DEAD) echo "not logging" ;;
    LIVELOCK) echo "livelocked" ;;
    STALLED) echo "stalled" ;;
    BLOCKED-UNLANDABLE) echo "blocked on a bead that cannot land" ;;
    BLOCKED-NOT-FILED) echo "blocked on a bead that was never filed" ;;
    *) echo "$1" ;;
  esac
}

OUT=()
if [ "$alert_count" -gt 0 ] || [ "$no_progress" = "1" ]; then
  OUT+=("**Mjölnir's loop is stuck.**" "")
else
  OUT+=("**Mjölnir's lanes.**" "")
fi

for lane in $LANES; do
  st="${lane_status[$lane]:-}"
  line="- **$lane — $(label_for "$st").**"
  detail="${lane_detail[$lane]:-}"
  [ -n "$detail" ] && line="$line $detail."
  case "$st" in
    BLOCKED|BLOCKED-UNLANDABLE|BLOCKED-NOT-FILED|LIVELOCK|STALLED|DEAD)
      [ -n "${lane_bead[$lane]:-}" ] && line="$line Bead: \`${lane_bead[$lane]:-}\`."
      ;;
  esac
  OUT+=("$line")
done

if [ "$no_progress" = "1" ]; then
  OUT+=("- **the loop has closed no bead for $progress_hours h** while $runnable_count bead(s) sit runnable and $open_bead_count are open.")
fi

OUT+=("")
OUT+=("Beads closed: $closed_bead_count. Open: $open_bead_count. Runnable right now: $runnable_count.")
printf '%s\n' "${OUT[@]}"
printf 'Checked %s against `%s` %s.\n' "$(now_stamp)" "$BRIEF_REF" "$(git rev-parse --short "$BRIEF_REF" 2>/dev/null)"
exit 0
