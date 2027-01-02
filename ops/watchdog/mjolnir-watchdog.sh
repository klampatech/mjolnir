#!/usr/bin/env bash
# mjolnir watchdog — keeps ONE bead lane alive.
#
#   MJOLNIR_LANE=logic|art|infra ./mjolnir-watchdog.sh
#
# Adapted from the sibling pool-game lane's watchdog. The session resolution,
# the quota gate, the rotation ladder, the stall detection and the delivery
# proof are that script's, kept because they are hard-won. What is mjolnir's:
# the LANE FILTER (a bead declares `**Lane:**`) and the DEPENDENCY GATE (a
# bead waits until every dependency's scorecard is all-PASS on ANY branch,
# including a branch belonging to another lane).
#
#   cron (no_agent, every 1m)
#     └─ this script
#          ├─ find the workspace by LABEL (never a hardcoded pane id)
#          ├─ read the agent's status + its session file (the ground truth)
#          ├─ pick the FIRST bead whose scorecard is not terminal (see
#          │  scorecard-done.sh: all-PASS/MANUAL or merged terminal failure)
#          ├─ prompt the agent with a POINTER to that bead's brief
#          ├─ PROVE the prompt landed (the session file must grow)
#          └─ stdout: EMPTY unless something needs a human
#
# The queue is a DIRECTORY of numbered briefs, each with its own scorecard
# (queue/NN-*.md + queue/scorecards/NN-*-scorecard.md). The watchdog picks the
# first entry whose scorecard is not terminal on main (or on the bead's own
# branch), so the lane advances itself — no human in the loop, and the
# completion signal IS the acceptance criteria, so the two cannot drift apart.
set -uo pipefail

export PATH="/home/kyle/.local/bin:/home/kyle/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

# The agent inherits this script's environment, and the repo's browser probes
# spawn a bare "python3". If a PYTHONPATH from some other interpreter (a
# cp314 venv's site-packages) is on it, the system python loads foreign
# binaries and every probe dies on "cannot import name '_imaging'". The lane
# then cannot get a green gate, and cannot merge. Drop it: the interpreter
# finds its own packages.
unset PYTHONPATH

# MJOLNIR LANE. One script, three lanes: logic, art, infra. Each lane has
# its own worktree, its own state dir, its own herdr agent and its own cron.
#
# The lane is what makes the parallelism safe: a bead declares `**Lane:**`, and
# this lane only ever picks up its own beads, so the three lanes never fight
# over a file.
LANE="${MJOLNIR_LANE:-${1:-}}"
case "$LANE" in
  logic|art|infra) ;;
  *) echo "usage: MJOLNIR_LANE=logic|art|infra $0" >&2; exit 64 ;;
esac
REPO="${MJOLNIR_LANE_REPO:-/home/kyle/Development/mjolnir-lane-$LANE}"   # the LANE's worktree, not the operator's
STATE_DIR="$HOME/.hermes/state/mjolnir-$LANE"
LOG="$STATE_DIR/watchdog.log"
WATCHDOG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"   # where scorecard-done.sh lives
WS_LABEL="mjolnir-$LANE"
AGENT_NAME="mjolnir-$LANE"
DM_TARGET="discord:klampa0247"
DRYRUN="${WW_DRYRUN:-0}"   # 1 = decide and log, but touch nothing

mkdir -p "$STATE_DIR"
log() {
  local msg="$*"
  # B143: EVERY decision line names the pairing (harness/model/effort/route),
  # and a harness mismatch stays visible on every tick. Wrapping log() keeps
  # that guarantee for every early exit and every later branch at once - a
  # line that says "decision:" without saying what the lane is running is the
  # bug this bead closes.
  if [ "${msg#decision:}" != "$msg" ]; then
    case "$msg" in
      *"the pane is running a"*) msg="$msg $(pairing_fields)" ;;
      *) msg="$msg $(pairing_note)" ;;
    esac
  fi
  printf '%s [%s] %s\n' "$(date -Is)" "$(basename "$0" .sh)" "$msg" >>"$LOG"
}
now() { date +%s; }

# --- the harness and the model come from the SHARED DEFAULTS -----------------
# The house policy is ~/.hermes/harness-pairings.yaml: which harness serves
# which class of work, and on which model. THIS lane is an autonomous lane --
# a loop that takes a bead off a queue, implements it, and takes the next one,
# one fresh context each -- and the policy pairs that class with PI on
# DeepSeek-Flash.
#
# It USED to be hardcoded to Claude Code on DeepSeek-Flash, which is
# off-policy on BOTH halves: Claude Code's pairing is MiniMax-M3.1-Flash (it
# is kept for architecture and review), and DeepSeek-Flash's pairing is Pi.
# So the lane was paying Claude Code's machinery to run the cheapest model --
# and it drifted away from the defaults every time the defaults changed.
#
# The pairing is RESOLVED, not copied: change the policy file and the lane
# follows it. MJOLNIR_HARNESS pins a whole pairing as harness:model:effort
# (the canary, and the rollback); without it the policy decides.
HARNESS_TASK="${MJOLNIR_HARNESS_TASK:-autonomous-lane}"
PAIRINGS_FILE="${HARNESS_PAIRINGS:-$HOME/.hermes/harness-pairings.yaml}"
resolve_pairing() {
  python3 - "$PAIRINGS_FILE" "$HARNESS_TASK" <<'PY'
import re, sys
path, want = sys.argv[1], sys.argv[2]
# The policy's own pairing for this class. The fallback is the SAME pairing,
# so a missing or unreadable policy file cannot strand the lane.
DEFAULT = ("pi", "DeepSeek-Flash", "minimax", "high")
try:
    text = open(path).read()
    block = text.split("pairings:", 1)[1].split("\nlanes:", 1)[0]
except Exception:
    print(" ".join(DEFAULT)); raise SystemExit(0)
entries, cur = [], None
for line in block.split("\n"):
    m = re.match(r"\s*-\s*task:\s*(\S+)", line)
    if m:
        cur = {"task": m.group(1)}; entries.append(cur); continue
    if cur is None:
        continue
    m = re.match(r"\s*(harness|model|provider|effort):\s*(\S+)", line)
    if m:
        cur[m.group(1)] = m.group(2)
e = next((x for x in entries if x["task"] == want), None)
if not e:
    print(" ".join(DEFAULT)); raise SystemExit(0)
print(e.get("harness", DEFAULT[0]), e.get("model", DEFAULT[1]),
      e.get("provider", DEFAULT[2]), e.get("effort", DEFAULT[3]))
PY
}
read -r PAIR_HARNESS PAIR_MODEL PAIR_PROVIDER PAIR_EFFORT <<<"$(resolve_pairing)"
if [ -n "${MJOLNIR_HARNESS:-}" ]; then
  # An explicit pin wins, and it is a WHOLE pairing: a harness with the wrong
  # model is the exact drift this block exists to stop, so the pin carries
  # the model too.
  IFS=':' read -r p_h p_m p_e <<<"$MJOLNIR_HARNESS"
  PAIR_HARNESS="${p_h:-$PAIR_HARNESS}"
  PAIR_MODEL="${p_m:-$PAIR_MODEL}"
  PAIR_EFFORT="${p_e:-$PAIR_EFFORT}"
fi
AGENT_KIND="$PAIR_HARNESS"

# B143: the pairing is policy-driven, so the harness can change under a live
# agent. The log must say what the lane is running on EVERY decision line,
# including the early exits (an idle lane with an empty queue), and a mismatch
# between the pane's running agent and the wanted harness must never be
# invisible - even though the rotation itself waits for work.
pairing_fields() {
  local route="${CUR_ROUTE:-}"
  [ -n "$route" ] || route=$(cat "$STATE_DIR/route" 2>/dev/null || echo pool)
  printf 'harness=%s model=%s effort=%s route=%s' "$AGENT_KIND" "$PAIR_MODEL" "$PAIR_EFFORT" "$route"
}
pairing_note() {
  local note
  note=$(pairing_fields)
  if [ -n "${AGENT_RUNNING:-}" ] && [ "$AGENT_RUNNING" != "$AGENT_KIND" ]; then
    note="$note | the pane is running a $AGENT_RUNNING agent and the lane wants $AGENT_KIND — rotating onto it when a bead lands"
  fi
  printf '%s' "$note"
}

case "$AGENT_KIND" in
  pi|claude) ;;
  *)
    # A harness this watchdog cannot read the output of would look like a
    # silent lane. Fall back to the pairing we know how to drive, loudly.
    bad_harness="$AGENT_KIND"
    AGENT_KIND="pi"; PAIR_HARNESS="pi"
    log "decision: the resolved harness '$bad_harness' is not one this watchdog can drive — falling back to pi"
    ;;
esac
# The Pi harness gets its OWN per-lane config directory, so the three lanes
# never share a provider config, a model, or a session file.
PI_AGENT_DIR="$STATE_DIR/agent"

SETTLE_SEC=45          # the session file must be quiet this long before a re-prompt
STALL_SEC=1500        # status=working but no growth for 25 min => wedged
BUSY_MAX_SEC=3600     # a child younger than this counts as an in-flight tool call
MIN_GAP_SEC=60         # minimum gap between two prompts
DELIVER_WAIT=90        # how long to wait for the session file to grow (a slow
                       # prefill on the local model can take a minute before the
                       # first token, and the session file only grows when the
                       # first call COMPLETES)
ESC_COOLDOWN=1800      # escalation cooldown
PREFILL_CEILING=250000  # prompt tokens above which the session is rotated
MAX_OUTPUT_TOKENS=65536 # the harness's own max_tokens for the lane (M3 thinks
                        # for tens of thousands of tokens; the Claude Code
                        # default of 32000 truncates the ANSWER away)
# Overridable so the fallback path can be TESTED without exhausting the real
# pool: MJOLNIR_QUOTA_URL points the gate at a stub that reports every key
# locked, which is how the local-model lease gets exercised.
QUOTA_URL="${MJOLNIR_QUOTA_URL:-http://127.0.0.1:8792/v1/keys}"   # the lane's model pool (MiniMax)
# The loop's pool is ITS OWN proxy on :8792, and that pool holds BUCKET A
# ONLY (MINIMAX_API_KEY). The shared Evo proxy on :8789 carries both keys,
# so pointing the lanes at it round-robined every lane request across
# bucket A and bucket B and drained BOTH counters together. Kyle, 2026-12-30:
# "Set the loop to only use the bucket A key instead of draining both."
# The squad's pool (:8790) and the codex lane's (:8791) are untouched.
# The FALLBACK model: the Mac mini's imprint qwen4. The router on :8100
# carries the LIVE model id (/active); LM Studio on :1234 carries the
# Anthropic wire, which is what Claude Code speaks - so the SAME harness
# keeps working and only the endpoint changes.
MACMINI_ROUTER="http://172.27.217.196:8100"
MACMINI_LMSTUDIO="http://172.27.217.196:1234"
# "Is the resident chat model OURS" is answered by the ENGINE's loaded
# context length, not by a name: our build is 1,048,576 tokens, Tone's
# retired one is 131,072, and the house compaction trigger (262,144) sits
# between them. So the gate moves with the build and no model id is
# hardcoded anywhere - a build swap cannot strand the lane.
MACMINI_MIN_CTX=262144
# How long the lane will hold the local-model lease while the Mac mini is
# mid-handover (Tone's model still up, or ours still loading) before it
# parks and says so. The handover itself takes ~20-60 s.
MACMINI_WAIT_SEC=600
# Tone's window: the Mac mini's GPU belongs to Tone's fork bot from 08:00
# to 12:00 CST, WEEKDAYS ONLY. Inside it the box is not ours and contention
# is expected; outside it the same symptoms are a fault.
#
# The window and the grace live in macmini-window.sh so they can be TESTED —
# the watchdog is one long script that decides and then acts, and a decision
# that cannot be exercised drifts. See that file for the override knobs.
TONE_WINDOW_HELPER="$WATCHDOG_DIR/macmini-window.sh"
ROUTE_FILE="$STATE_DIR/route"
# When this lane started waiting for the Mac mini to hand over. Absent = not
# waiting. A lane that waits must eventually park, or it would hold the
# local-model lease forever on a box that is never coming back.
WAIT_FILE="$STATE_DIR/waiting_for_macmini_since"
# When this lane first wanted to change routes while the agent was mid-turn.
# The wait is bounded by the grace, so this file is what makes the bound
# countable across watchdog ticks.
SWITCH_WAIT_FILE="$STATE_DIR/route_switch_since"
QUOTA_FLOOR=5          # percent of the window left below which we do NOT start a turn

# --- the local model is a SINGLE-SESSION resource ---------------------------
# The Mac mini's qwen4 (LM Studio on :1234, the router on :8100) serves ONE
# session at a time. Two Claude Code sessions against it at once is what Kyle
# saw break on 2026-12-29: the second one stalls, truncates, or drags the
# model down for both. The MiniMax pool on :8792 has NO such limit - it is a
# proxy in front of a key pool - so the lease only engages on the `macmini`
# route, and the three lanes run in parallel on the pool exactly as before.
#
# The lease is a LEASE: the holder refreshes it every tick, and a lease whose
# owner has gone quiet for LOCK_TTL is broken, so a lane that dies mid-turn
# cannot hold the local model hostage forever.
#
# The lease names the contended RESOURCE, not the project: gbrain-cycle.sh and
# scambaiter-watchdog.py talk to that same endpoint.
LOCK_DIR="${MJOLNIR_LOCAL_MODEL_LOCK:-$HOME/.hermes/state/local-model.lock.d}"
LOCK_TTL=600           # seconds before a silent holder's lease is broken

mkdir -p "$STATE_DIR"

esc() {
  local key="$1"; local cd="$STATE_DIR/escalate_$key"
  # A DRY RUN MUST TOUCH NOTHING. The flag means "decide and log", and it
  # used to deliver Discord messages anyway - which is how a test run
  # escalated to a human. The guard comes AFTER the local declarations:
  # under `set -u`, naming $key before it is declared is an unbound-variable
  # error, which kills the script instead of quieting it.
  if [ "$DRYRUN" = "1" ]; then log "DRYRUN escalation[$key] $2"; return 0; fi
  local last=0; [ -f "$cd" ] && last=$(cat "$cd" 2>/dev/null || echo 0)
  local t; t=$(now)
  if [ $((t - last)) -ge "$ESC_COOLDOWN" ]; then
    printf '%s' "$t" >"$cd"
    hermes send --to "$DM_TARGET" --quiet "mjolnir $LANE lane watchdog — $2" >/dev/null 2>&1 || true
    log "ESCALATE[$key] $2"
  fi
  return 0
}

# --- tools -------------------------------------------------------------------
for t in herdr jq git; do
  command -v "$t" >/dev/null 2>&1 || { echo "watchdog: missing $t" >&2; exit 3; }
done
[ -d "$REPO" ] || { echo "watchdog: repo missing" >&2; exit 3; }
cd "$REPO" || exit 3

# --- stand-down / park -------------------------------------------------------
if [ -f "$STATE_DIR/COMPLETE" ]; then
  log "decision: stand-down (COMPLETE marker)"; exit 0
fi
if [ -f "$STATE_DIR/paused_until" ]; then
  until_ts=$(cat "$STATE_DIR/paused_until" 2>/dev/null || echo 0)
  case "$until_ts" in (*[!0-9]*|"") until_ts=0 ;; esac
  if [ "$until_ts" -gt "$(now)" ]; then
    log "decision: paused until $(date -d "@$until_ts" '+%F %T') — not prompting"; exit 0
  fi
  rm -f "$STATE_DIR/paused_until"; log "pause expired — resuming"
fi

# --- locate the workspace ----------------------------------------------------
# By the LANE's cwd first: herdr labels a workspace from its directory, so a
# fixed label breaks the moment the worktree is renamed. The label is only a
# fallback.
AGENTS_JSON=$(herdr agent list 2>/dev/null)
PANES_JSON=$(herdr pane list 2>/dev/null)
WS_ID=$(printf '%s' "$PANES_JSON" | jq -r --arg r "$REPO" \
  '.result.panes[]? | select(.cwd==$r or .foreground_cwd==$r) | .workspace_id' | head -1)
if [ -z "$WS_ID" ] || [ "$WS_ID" = "null" ]; then
  WS_ID=$(herdr workspace list 2>/dev/null | jq -r --arg l "$WS_LABEL" \
    '.result.workspaces[]? | select(.label==$l) | .workspace_id' | head -1)
fi
if [ -z "$WS_ID" ] || [ "$WS_ID" = "null" ]; then
  # "There is no pane" is a SETUP condition, not a transient one. Tell the
  # human ONCE, then stay quiet until a workspace appears. A 30-minute
  # cooldown would still repeat it forever while the lane is simply not
  # configured yet — which is the state the lane is in before Kyle starts it.
  if [ -f "$STATE_DIR/workspace_missing_notified" ]; then
    log "held: no workspace holds the lane worktree ($REPO) — already reported, staying quiet"
    exit 0
  fi
  log "decision: no workspace holds the lane worktree ($REPO) — escalating ONCE"
  # The marker is written ONLY on a live run. A dry run must not silence the
  # real escalation: if the marker existed after a dry run, the first live
  # run would stay quiet and the human would never be told.
  if [ "$DRYRUN" != "1" ]; then
    printf '%s' "$(now)" >"$STATE_DIR/workspace_missing_notified"
  fi
  esc "workspace" "no herdr workspace holds the mjolnir $LANE lane worktree ($REPO) — the lane has no pane. This is reported ONCE; create a herdr workspace with that worktree as its cwd and the lane will start on its own."
  exit 0
fi
# A workspace exists now — clear the once-ever marker, so a future
# regression is reported again rather than staying silent forever.
rm -f "$STATE_DIR/workspace_missing_notified"
PANE=$(printf '%s' "$AGENTS_JSON" | jq -r --arg w "$WS_ID" \
  '.result.agents[]? | select(.workspace_id==$w) | .pane_id' | head -1)
STATUS=$(printf '%s' "$AGENTS_JSON" | jq -r --arg w "$WS_ID" \
  '.result.agents[]? | select(.workspace_id==$w) | .agent_status' | head -1)
# WHICH harness is running in the pane. The pairing can change under a live
# agent - the policy file moved - and the pane keeps its old agent until
# something rotates it. The watchdog has to know, because a lane that prompts
# the wrong harness reads the wrong session file: it cannot see a truncated
# turn, cannot see the turn end, and cannot prove the prompt landed.
AGENT_RUNNING=$(printf '%s' "$AGENTS_JSON" | jq -r --arg w "$WS_ID" \
  '.result.agents[]? | select(.workspace_id==$w) | (.agent // "")' | head -1)
SESSION=$(printf '%s' "$AGENTS_JSON" | jq -r --arg w "$WS_ID" \
  '.result.agents[]? | select(.workspace_id==$w) | (.agent_session.value // .agent_session_id // "")' | head -1)
# No agent row means the pane may still hold a plain shell — look the pane up.
if [ -z "$PANE" ]; then
  PANE=$(herdr pane list 2>/dev/null | jq -r --arg w "$WS_ID" \
    '.result.panes[]? | select(.workspace_id==$w) | .pane_id' | head -1)
  STATUS="unknown"
fi

# --- the ground truth: the agent's session file ------------------------------
# Claude Code's session identity is a UUID, NOT a path: stat()ing it reads a
# file that does not exist, so every size check reads 0 and every prompt looks
# undelivered. Resolve the id to its file first.
resolve_session_file() {
  local id="$1" f
  [ -n "$id" ] || return 1
  if [ -f "$id" ]; then echo "$id"; return 0; fi
  f=$(ls -1 "$HOME"/.claude/projects/*/"$id".jsonl 2>/dev/null | head -1)
  [ -n "$f" ] && { echo "$f"; return 0; }
  return 1
}
# The epoch of the CURRENT agent incarnation. A session file that predates it
# belongs to an agent that no longer exists.
#
# Why this has to exist: a rotation replaces the PROCESS, but Pi only writes
# its session file once it has done something. So the old session file stays
# the newest one on disk, and the next tick resolves it again, measures the
# same 284364 tokens, and rotates again - forever. The 2027-01-02 infra
# livelock. The rotation has to leave a mark that says "the session I am
# abandoning is not the session I am running".
session_epoch() {
  local e
  e=$(cat "$STATE_DIR/session_epoch" 2>/dev/null) || e=0
  case "$e" in ''|*[!0-9.]*) e=0 ;; esac
  printf '%s' "$e"
}

# Pi reports NO session id to herdr (only Claude Code does), so the file is
# found by the lane's OWN agent dir and by the cwd the session recorded. The
# agent dir is per-lane, so a session in another worktree is another lane's
# business and is never read here.
resolve_pi_session_file() {
  local f
  f=$(python3 - "$PI_AGENT_DIR/sessions" "$REPO" "$(session_epoch)" <<'PY'
import glob, json, os, sys
root, want = sys.argv[1], sys.argv[2]
try:
    epoch = float(sys.argv[3] or 0)
except ValueError:
    epoch = 0.0
best = None
for p in glob.glob(os.path.join(root, "*", "*.jsonl")):
    try:
        with open(p, errors="replace") as fh:
            first = fh.readline()
        d = json.loads(first)
    except Exception:
        continue
    if d.get("type") != "session" or d.get("cwd") != want:
        continue
    try:
        m = os.path.getmtime(p)
    except OSError:
        continue
    # Older than the current agent: it is the record of an agent that was
    # rotated away from, not the record of the one running now.
    if m <= epoch:
        continue
    if best is None or m > best[0]:
        best = (m, p)
print(best[1] if best else "")
PY
)
  [ -n "$f" ] && { echo "$f"; return 0; }
  return 1
}
case "$AGENT_KIND" in
  pi) SESS_FILE=$(resolve_pi_session_file) || SESS_FILE="" ;;
  *) SESS_FILE=$(resolve_session_file "${SESSION:-}") || SESS_FILE="" ;;
esac
SESS_SIZE=0; SESS_MTIME=0
if [ -n "$SESS_FILE" ]; then
  SESS_SIZE=$(stat -c %s "$SESS_FILE" 2>/dev/null || echo 0)
  SESS_MTIME=$(stat -c %Y "$SESS_FILE" 2>/dev/null || echo 0)
fi
AGE=$(( $(now) - ${SESS_MTIME:-0} ))
[ "$AGE" -lt 0 ] && AGE=0
# No session file at all (the agent has never been prompted): the settle window
# must not swallow the very first prompt.
if [ "${SESS_MTIME:-0}" = "0" ]; then AGE=$(( ${SETTLE_SEC} + 1 )); fi

# --- what the LAST call looked like -------------------------------------------
# A turn that ended with stop_reason=max_tokens produced no visible output: the
# model's thinking ate the whole output budget. That is a FAILED turn, not a
# finished bead — and the harness is the only place that knows. Read it here.
LAST_STOP=""; LAST_TEXT=0; PROMPT_TOKENS=0
if [ -n "$SESS_FILE" ] && [ -f "$SESS_FILE" ]; then
  read -r LAST_STOP LAST_TEXT PROMPT_TOKENS <<<"$(python3 - "$SESS_FILE" <<'PY'
import json, sys
path = sys.argv[1]
stop, text, ptok = "", 0, 0
TRUNCATED = ("max_tokens", "length")
try:
    with open(path, errors="replace") as fh:
        for line in fh:
            try: d = json.loads(line)
            except Exception: continue
            # Claude Code: one row per assistant message.
            if d.get("type") == "assistant":
                m = d.get("message") or {}
                u = m.get("usage") or {}
                # Claude Code writes a SYNTHETIC end-of-turn row (model
                # <synthetic>) after the last real call. Looking at that row
                # hides the truncated call underneath it, which is exactly the
                # one that matters. Only consider rows from a real model.
                if (m.get("model") or "") == "<synthetic>": continue
                if not u: continue
                stop = m.get("stop_reason") or stop
                text = sum(len(b.get("text", "")) for b in (m.get("content") or [])
                           if isinstance(b, dict) and b.get("type") == "text")
                ptok = (u.get("input_tokens") or 0) + (u.get("cache_read_input_tokens") or 0)
                continue
            # Pi: one row per message, the assistant's inside "message".
            if d.get("type") == "message":
                m = d.get("message") or {}
                if m.get("role") != "assistant": continue
                u = m.get("usage") or {}
                if not u: continue
                # Pi NORMALISES the provider's stop reason ("stop") and keeps
                # the raw one ("end_turn") beside it. A truncated turn is
                # "max_tokens" in the raw field, and normalising it here keeps
                # the truncation gate the same for both harnesses.
                raw = m.get("rawStopReason") or ""
                norm = m.get("stopReason") or ""
                if raw in TRUNCATED or norm in TRUNCATED:
                    stop = "max_tokens"
                else:
                    stop = norm or raw or stop
                text = sum(len(b.get("text", "")) for b in (m.get("content") or [])
                           if isinstance(b, dict) and b.get("type") == "text")
                ptok = (u.get("input") or 0) + (u.get("cacheRead") or 0)
except Exception:
    pass
print(stop or "none", text, ptok)
PY
)"
fi

# --- the busy signal: young child processes = a tool call in flight ---------
PANE_PID=$(herdr pane process-info --pane "$PANE" 2>/dev/null \
  | jq -r '.result.process_info.foreground_processes[0].pid // empty')
BUSY=0
if [ -n "$PANE_PID" ]; then
  YOUNG=$(ps --ppid "$PANE_PID" -o etimes= 2>/dev/null | awk -v max="$BUSY_MAX_SEC" '$1 < max' | wc -l)
  BUSY="$YOUNG"
fi

# --- the quota gate: the lane's model pool ----------------------------------
# The lane's Claude Code runs on the local MiniMax pool (:8792, bucket A
# only - see QUOTA_URL above). The pool
# round-robins across the healthy keys and fails over on a quota error, so the
# gate asks whether the pool can still serve (its best unlocked key) rather
# than whether every key is healthy. An unreadable quota MUST fail closed —
# escalate once, never prompt blind.
quota_ok() {
  local body pct
  body=$(curl -s --max-time 10 "$QUOTA_URL" 2>/dev/null) || return 2
  [ -n "$body" ] || return 2
  pct=$(printf '%s' "$body" | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
except Exception:
    print(''); raise SystemExit(0)
keys = [k for k in d.get('keys', []) if not k.get('locked_for_seconds')]
pcts = [k.get('quota_interval_remaining_pct') for k in keys]
pcts = [p for p in pcts if isinstance(p, (int, float))]
# The pool ROUND-ROBINS across the healthy keys and fails over on a quota
# error, so the question is not whether the worst key is empty but whether the
# pool can still serve: one key above the floor is enough. Gating on the worst
# key parks the lane while a healthy key sits idle.
# EVERY KEY LOCKED IS NOT "unreadable" - it is EXHAUSTED, which is a
# DIFFERENT answer: an exhausted pool means fall back to the Mac mini, while
# an unreadable pool means fail closed and park. Reading them as the same
# thing parks the lane when it could have kept working.
print(max(pcts) if pcts else 'exhausted')
")
  [ -n "$pct" ] || return 2
  # Every key locked: the pool CANNOT serve. That is exhaustion, not a read
  # failure, and the fallback handles it.
  [ "$pct" = "exhausted" ] && return 1
  [ "$pct" -ge "$QUOTA_FLOOR" ] || return 1
  return 0
}

# --- the local-model lease --------------------------------------------------
# The lease is a directory, because mkdir is the one atomic primitive every
# POSIX shell has. The owner file inside names the holder and the time it
# last refreshed, which is what makes a stale lease breakable.
lock_owner() { cat "$LOCK_DIR/owner" 2>/dev/null || echo ""; }

lock_held_by_me() {
  local o; o=$(lock_owner)
  [ -n "$o" ] && [ "${o%% *}" = "$LANE" ]
}

lock_refresh() {
  [ "$DRYRUN" = "1" ] && return 0     # a dry run touches nothing
  [ -d "$LOCK_DIR" ] || return 1
  printf '%s %s %s\n' "$LANE" "$$" "$(now)" >"$LOCK_DIR/owner" 2>/dev/null || true
  return 0
}

lock_release() {
  [ "$DRYRUN" = "1" ] && return 0     # a dry run touches nothing
  [ -d "$LOCK_DIR" ] || return 0
  local o; o=$(lock_owner)
  case "$o" in
    "$LANE "*) rm -rf "$LOCK_DIR" ;;
  esac
  return 0
}

# Take (or refresh) the lease for the local model. 0 = ours, 1 = another
# lane holds it.
lease_for_local_model() {
  if lock_held_by_me; then
    lock_refresh
    return 0
  fi
  if [ "$DRYRUN" = "1" ]; then
    if [ -d "$LOCK_DIR" ]; then
      log "dryrun: the local model is busy with the $(lock_owner | cut -d' ' -f1) lane - would wait"
      return 1
    fi
    log "dryrun: would take the local-model lease"
    return 0
  fi
  if lock_take; then
    log "action: took the local-model lease (the Mac mini's qwen4 serves one session at a time)"
    return 0
  fi
  return 1
}

lease_release_if_mine() {
  lock_held_by_me && lock_release
  return 0
}

# 0 = the lease is ours, 1 = another lane holds it.
lock_take() {
  local o t age t_now
  [ "$DRYRUN" = "1" ] && return 1     # a dry run touches nothing
  if mkdir "$LOCK_DIR" 2>/dev/null; then
    printf '%s %s %s\n' "$LANE" "$$" "$(now)" >"$LOCK_DIR/owner" 2>/dev/null || true
    return 0
  fi
  o=$(lock_owner)
  t=$(printf '%s' "$o" | awk '{print $3}')
  case "$t" in (*[!0-9]*|"") t=0 ;; esac
  t_now=$(now); age=$(( t_now - t ))
  if [ "$age" -gt "$LOCK_TTL" ]; then
    # The holder is gone - it crashed, or its watchdog stopped. A lease that
    # cannot expire is a deadlock wearing a lock's clothes.
    log "decision: the local-model lease is STALE (held by '$(printf '%s' "$o" | cut -d' ' -f1)' for ${age}s) - breaking it"
    rm -rf "$LOCK_DIR"
    if mkdir "$LOCK_DIR" 2>/dev/null; then
      printf '%s %s %s\n' "$LANE" "$$" "$t_now" >"$LOCK_DIR/owner" 2>/dev/null || true
      return 0
    fi
    return 1
  fi
  return 1
}

# --- the harness's own process, so a rotation can kill EXACTLY that one ------
# The match is on the FIRST argv token, never on a substring of the whole
# command line: "pi" is inside "pipe", inside "pid" and inside half the paths
# on this box, and a rotation that kills the wrong process is worse than no
# rotation at all. Both harnesses set argv[0] to their own name.
#
# The decision lives in harness-agent-pid.sh so a TEST can drive it with a
# fake /proc: the real one cannot be staged, and a decision that cannot be
# exercised drifts.
find_agent_pid() {
  bash "$WATCHDOG_DIR/harness-agent-pid.sh" "$REPO" "${1:-$AGENT_KIND}" "${MJOLNIR_PROC_ROOT:-/proc}"
}

# Start the lane's agent in the pane. The HARNESS decides the arguments:
# Claude Code takes --permission-mode bypassPermissions; Pi takes its
# per-lane agent dir, the model spec, and --approve -- Pi asks once per
# directory whether to trust the project's files, and a lane that waits for
# that answer waits forever.
start_agent() {
  # Stamp the epoch BEFORE the agent starts. A session file the NEW agent
  # writes is newer than the epoch; every session file the OLD agent wrote
  # is older. Stamping it first (not after) means the new agent's own first
  # session file can never fall on the wrong side of the line.
  printf '%s' "$(python3 -c 'import time; print(time.time())')" >"$STATE_DIR/session_epoch"
  local spec
  case "$AGENT_KIND" in
    pi)
      # The per-lane agent dir must hold the CURRENT route's provider config
      # BEFORE Pi starts: Pi reads it at startup, and a Pi with no provider
      # config starts perfectly well and then fails on every request.
      write_route_settings "$(current_route)" || return 1
      spec=$(pi_model_spec "$(current_route)") || return 1
      herdr agent start "$AGENT_NAME" --kind pi --pane "$PANE" --timeout 60000 \
        -- --approve --agent-dir "$PI_AGENT_DIR" --model "$spec" >/dev/null 2>&1
      ;;
    *)
      export CLAUDE_CODE_MAX_OUTPUT_TOKENS="$MAX_OUTPUT_TOKENS"
      herdr agent start "$AGENT_NAME" --kind "$AGENT_KIND" --pane "$PANE" --timeout 60000 \
        -- --permission-mode bypassPermissions >/dev/null 2>&1
      ;;
  esac
}

# --- rotate the session -------------------------------------------------------
# A FRESH context per bead. The lane's context grows to half a million tokens
# over a few beads, and MiniMax-M3's thinking grows with it — the turn then
# burns the whole output budget in thinking and returns nothing. Rotation is
# the cure for bloat; the ladder below is for an over-thinking model.
rotate_agent() {
  local reason="$1" pid kind
  log "action=rotating the lane's session (${reason})"
  # Kill the agent that is RUNNING, not the one the lane WANTS. On a harness
  # change the two are different processes, and the wanted one does not exist
  # yet - so looking for it finds nothing, the old agent stays in the pane,
  # and the new one cannot start (the pane is not at a shell prompt). The
  # lane then spins: it wants to rotate every tick and never can.
  kind="${AGENT_RUNNING:-$AGENT_KIND}"
  case "$kind" in claude|pi) ;; *) kind="$AGENT_KIND" ;; esac
  pid=$(find_agent_pid "$kind")
  [ -n "$pid" ] && { kill "$pid" 2>/dev/null; sleep 4; }
  for attempt in 1 2 3; do
    if start_agent; then
      log "rotated: a fresh $AGENT_KIND session in $PANE (attempt $attempt)"
      return 0
    fi
    sleep 6
  done
  log "ESCALATE[rotate] could not restart the lane's agent after a rotation"
  esc "rotate" "the mjolnir $LANE lane could not restart its agent after a session rotation"
  return 1
}

# --- the model route ---------------------------------------------------------
# The lane runs on ONE model at a time. The route is recorded in the lane's
# state dir, so a rotation cannot silently change the model the lane is
# working on.
#
#   pool-a  DeepSeek-Flash through the loop's own MiniMax key proxy on
#           :8792 - a pool with BUCKET A ONLY, so the three lanes spend
#           one key instead of draining both (Kyle, 2026-12-30)
#   pool    the shared Evo proxy on :8789 (both keys) - the old route
#   macmini the Mac mini's imprint qwen4 through LM Studio's Anthropic wire
#
# The Mac mini is NOT always available: its GPU belongs to Tone's fork bot
# 08:00-12:00 CST on weekdays. Then the lane parks, because a park is
# honest and a turn that cannot finish is not.

# Tone's window. WEEKDAYS ONLY - the window is Mon-Fri, not daily.
# The rule and its grace live in macmini-window.sh (testable, no side
# effects). MJOLNIR_TONE_WINDOW=1/0 overrides the clock for the tests.
in_tone_window() {
  local out
  # FAIL CLOSED. If the helper cannot be consulted - it is missing, it is
  # unreadable, it printed something that is not 0 or 1 - we must NOT
  # conclude "the window is open". That conclusion is the one that lets a
  # lane talk to Tone's GPU, so an unknown window is treated as a CLOSED
  # window: the Mac mini stays off limits until the helper answers again.
  # The helper ships beside the watchdog and is deployed by the same
  # script, so "unknown" means a broken deployment - and a broken
  # deployment must cost us the fallback, not the other guy's GPU.
  out=$("$TONE_WINDOW_HELPER" tone 2>/dev/null) || out=""
  case "$out" in
    0) return 1 ;;
    1) return 0 ;;
    *)
      log "decision: the Tone-window helper did not answer (got '${out:-nothing}') — treating the window as CLOSED (the Mac mini stays off limits)"
      return 0
      ;;
  esac
}

# How long a lane may keep talking to the Mac mini AFTER the watchdog has
# decided the lane must leave it. SHORT inside Tone's window - the box is
# his GPU then, and a turn in flight is worth abandoning rather than one
# more second of contention against his bot. LONG outside it - the box is
# ours and the turn is our own work.
macmini_grace() {
  "$TONE_WINDOW_HELPER" grace 2>/dev/null || echo 1800
}

# The model id the lane may NAME comes from the ENGINE's own registry, and
# only when the resident model is OURS.
#
# It used to come from the router's /active, which reports WHATEVER chat
# model is resident - and during Tone's handover that is Tone's retired
# `qwen/qwen4-35b-a3b` (131,072 tokens), because the keeper is hands-off
# until 12:00 and its first pass lands at ~12:01:57. The watchdog read
# /active at 12:01:21, took the id it found, and wrote it into the lane's
# .claude/settings.local.json. The lane's own probe PASSED (Tone's model
# really was servable at that instant), so the route was accepted - and
# then every lane request made LM Studio JIT-LOAD that retired catalogue
# entry as a SECOND ~27 GB instance on a 40 GiB budget. The keeper's
# one-model guard evicted it every 150 s and each eviction killed the
# lane's in-flight Anthropic stream: "Model unloaded by user or API
# request", 21 times in one window on 2026-12-30 and the same on
# 2026-12-29, then Splash's one-hour quarantine and a 400 "Failed to load
# model".
#
# The registry is read from the ENGINE (not the router) because the engine
# is what will serve the request. A resident id cannot be JIT-loaded, so it
# cannot pull a second model onto the GPU, so the keeper has nothing to
# evict mid-request. See macmini-model-id.sh for the full note.
macmini_model_id() {
  curl -s --max-time 10 "$MACMINI_LMSTUDIO/api/v1/models" 2>/dev/null \
    | MACMINI_MIN_CTX="$MACMINI_MIN_CTX" \
      "$WATCHDOG_DIR/macmini-model-id.sh" 2>/dev/null
}

# Is the Mac mini REACHABLE? A box that is up but not yet serving OUR model
# is mid-handover - Tone's model still resident, or ours still loading - and
# it becomes ours in ~20-60 s. Parking the lane for that is a false "no
# model": on 2026-12-29 it parked the logic lane three times (12:33, 13:13,
# 13:48) while the box was seconds away from being usable. So the lane
# WAITS, holding the local-model lease, and only parks if the box is
# unreachable or the wait times out.
#
# This asks the ENGINE, not the router: the router answers even when the
# engine is down, and "the proxy is up" is not "the model is here".
macmini_reachable() {
  local body
  body=$(curl -s --max-time 10 "$MACMINI_LMSTUDIO/api/v1/models" 2>/dev/null) || return 1
  printf '%s' "$body" | python3 -c '
import sys, json
try:
    doc = json.load(sys.stdin)
except Exception:
    raise SystemExit(1)
raise SystemExit(0 if isinstance(doc, dict) and "models" in doc else 1)
' 2>/dev/null
}

# Probe the door the CLIENT uses, with a REAL completion: /v1/models answers
# 200 on a wedged engine, so it proves nothing.
macmini_can_serve() {
  in_tone_window && return 1
  local id code
  id=$(macmini_model_id); [ -n "$id" ] || return 1
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 -X POST \
    "$MACMINI_LMSTUDIO/v1/messages" \
    -H 'Content-Type: application/json' -H 'x-api-key: unused' \
    -H 'anthropic-version: 2023-06-01' \
    -d "{\"model\":\"$id\",\"max_tokens\":16,\"messages\":[{\"role\":\"user\",\"content\":\"ping\"}]}" 2>/dev/null)
  [ "$code" = "200" ]
}

current_route() { [ -f "$ROUTE_FILE" ] && cat "$ROUTE_FILE" || echo pool; }

# Write the lane's Claude Code settings for a route. The settings file is the
# lane's model selection: Claude Code reads PROJECT settings with a higher
# precedence than the user's, and the user's env block overrides the shell
# environment - so this file, and only this file, moves the lane's model.
write_claude_settings() {
  local base_url="$1" model="$2" max_out="$3"
  mkdir -p "$REPO/.claude"
  cat >"$REPO/.claude/settings.local.json" <<JSON
{
  "env": {
    "ANTHROPIC_BASE_URL": "$base_url",
    "ANTHROPIC_AUTH_TOKEN": "unused",
    "ANTHROPIC_MODEL": "$model",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "$model",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "$model",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "$model",
    "ANTHROPIC_SMALL_FAST_MODEL": "$model",
    "CLAUDE_CODE_MAX_OUTPUT_TOKENS": "$max_out"
  }
}
JSON
  chmod 600 "$REPO/.claude/settings.local.json"
}

# Write the lane's PI config for a route. Pi has no project settings file, so
# the config is a DIRECTORY -- and it is PER LANE ($STATE_DIR/agent), because
# three lanes sharing one agent dir would share one provider config, one
# model and one session file, and the lanes would fight over the session.
#
# The model is the pairing's model (from the policy) for a pool route, and the
# Mac mini's RESIDENT id for the macmini route -- never a name typed in by
# hand, because a name that is not resident makes the engine JIT-load a
# second copy of a 27 GB model onto a 40 GiB box.
write_pi_agent_config() {
  local provider="$1" base_url="$2" model="$3" max_out="$4"
  [ -n "$model" ] || return 1
  mkdir -p "$PI_AGENT_DIR"
  cat >"$PI_AGENT_DIR/models.json" <<JSON
{
  "providers": {
    "$provider": {
      "baseUrl": "$base_url",
      "apiKey": "unused",
      "models": [
        {
          "id": "$model",
          "name": "$model",
          "api": "anthropic-messages",
          "reasoning": true,
          "input": ["text"],
          "contextWindow": 1048576,
          "maxTokens": $max_out
        }
      ]
    }
  }
}
JSON
  cat >"$PI_AGENT_DIR/auth.json" <<JSON
{
  "$provider": { "type": "api_key", "key": "unused" }
}
JSON
  cat >"$PI_AGENT_DIR/settings.json" <<JSON
{
  "defaultProvider": "$provider",
  "defaultModel": "$model",
  "enabledModels": ["$provider/$model"],
  "defaultThinkingLevel": "$PAIR_EFFORT",
  "modelThinkingLevels": { "$provider/$model": "$PAIR_EFFORT" },
  "quietStartup": true
}
JSON
  chmod 600 "$PI_AGENT_DIR"/*.json
}

# The model spec Pi is STARTED with: provider/model:thinking. The provider
# and the model come from the route, the thinking level from the pairing.
pi_model_spec() {
  local route="$1" provider model
  case "$route" in
    pool|pool-a) provider="$PAIR_PROVIDER"; model="$PAIR_MODEL" ;;
    macmini) provider="macmini"; model="$(macmini_model_id)" ;;
    *) return 1 ;;
  esac
  [ -n "$model" ] || return 1
  printf '%s/%s:%s' "$provider" "$model" "$PAIR_EFFORT"
}

# Write the lane's HARNESS CONFIG for a route. The config file IS the lane's
# model selection, and it is harness-shaped: Claude Code takes a project
# settings file, Pi takes a per-lane agent directory.
write_route_settings() {
  local route="$1" id
  case "$route" in
    pool|pool-a)
      # `pool-a` is the loop's own proxy on :8792 - a pool with BUCKET A
      # ONLY, so the three lanes spend one key instead of draining both.
      # `pool` is the shared Evo proxy on :8789 (both keys), kept as the
      # name for the same route so an older lane's route file still reads
      # as a pool route.
      local base_url="http://127.0.0.1:8792"
      [ "$route" = "pool" ] && base_url="http://127.0.0.1:8789"
      case "$AGENT_KIND" in
        pi) write_pi_agent_config "$PAIR_PROVIDER" "$base_url" "$PAIR_MODEL" 32768 ;;
        *) write_claude_settings "$base_url" "$PAIR_MODEL" 32768 ;;
      esac
      ;;
    macmini)
      id=$(macmini_model_id); [ -n "$id" ] || return 1
      case "$AGENT_KIND" in
        pi) write_pi_agent_config "macmini" "$MACMINI_LMSTUDIO" "$id" 131072 ;;
        *) write_claude_settings "$MACMINI_LMSTUDIO" "$id" 131072 ;;
      esac
      ;;
    *) return 1 ;;
  esac
  return 0
}

CUR_ROUTE="$(current_route)"
NEW_ROUTE="$CUR_ROUTE"

# --- Tone's window: the Mac mini is NOT ours 08:00-12:00 on weekdays -----
# It belongs to Tone's fork bot, so inside that window it is not available
# to us - and that must hold for a lane that is ALREADY on it, not only for
# one trying to enter it.
#
# THE HOLE THIS CLOSES. `macmini_can_serve` refused to let a lane ENTER the
# Mac mini inside the window, but the `CUR_ROUTE = macmini` branch said
# "stay" with no window check at all. On 2026-12-31 the art lane went onto
# the Mac mini at 00:37; the window opened at 08:00 with the lane still on
# it, and the watchdog deferred the switch on every tick because the agent
# was mid-turn - 51 requests into Tone's GPU before anyone noticed.
#
# The eviction is decided HERE, before the quota case, so it holds on every
# path - including the fail-closed one where the quota is unreadable.
TONE_EVICT=0
if [ "$CUR_ROUTE" = "macmini" ] && in_tone_window; then
  TONE_EVICT=1
  NEW_ROUTE=pool-a
  log "decision: the lane is on the Mac mini and Tone's window is open — leaving it"
fi

quota_rc=0; quota_ok || quota_rc=$?
case "$quota_rc" in
  # The pool is the loop's OWN proxy on :8792 - bucket A only. The route is
  # NAMED `pool-a` so that a lane whose route file still says `pool` is seen
  # as CHANGING route: the watchdog then rewrites the settings file and
  # rotates the agent at a rotation point (the endpoint cannot change under
  # a live client). Without the distinct name the lanes would keep talking
  # to :8789 forever.
  0) NEW_ROUTE=pool-a ;;
  1)
    if [ "$TONE_EVICT" = "1" ]; then
      # Both doors shut: the pool is exhausted AND the Mac mini is Tone's.
      # There is no model for us. The route still moves - so the agent stops
      # talking to Tone's GPU - and the lane parks honestly on the next tick.
      log "decision: no model — the pool is exhausted and the Mac mini is inside Tone's window"
    # The pool is exhausted. The local model is the only option left, and it
    # serves ONE session at a time - so the lease comes FIRST and the probe
    # comes second. A probe against a busy model just times out (25 s) and
    # the lane parks itself as "no model", which is the contention wearing a
    # different hat: on 2026-12-29, between 12:56 and 14:03, all three
    # lanes fell back to the local model at once and the probes timed out
    # against each other. WAITING FOR THE LEASE IS THE HONEST ANSWER.
    elif ! lease_for_local_model; then
      log "held: the local model is busy with the $(lock_owner | cut -d' ' -f1) lane — waiting for it"
      exit 0
    elif [ "$CUR_ROUTE" = "macmini" ]; then
      # Already on the local model, and the box is OURS (the eviction above
      # took the window case away). The route is established and the agent
      # may be mid-session against it, so DO NOT PROBE: a probe issued while
      # our own turn is in flight queues behind it, times out, and the lane
      # would park itself as "no model" - the contention wearing its own
      # hat. The lease is all that is needed to stay here.
      NEW_ROUTE=macmini
    elif macmini_can_serve; then
      NEW_ROUTE=macmini
    else
      # The Mac mini cannot serve us YET, and there are TWO different
      # reasons with two different answers:
      #   * MID-HANDOVER - the box is up but not serving our model yet
      #     (Tone's model still resident, or ours still loading). It becomes
      #     ours in ~20-60 s, so WAIT and hold the lease. Parking here was a
      #     false "no model": on 2026-12-29 it parked the logic lane three
      #     times while the box was seconds away from being usable.
      #   * UNAVAILABLE - park and say so.
      #
      # Inside Tone's window the box is not ours to wait on - it is his -
      # so that case parks, exactly as it always did.
      wait_since=$(cat "$WAIT_FILE" 2>/dev/null || echo 0)
      case "$wait_since" in (*[!0-9]*|"") wait_since=0 ;; esac
      t_now=$(now)
      if [ "$wait_since" -eq 0 ]; then
        wait_since=$t_now
        [ "$DRYRUN" = "1" ] || printf '%s' "$t_now" >"$WAIT_FILE" 2>/dev/null || true
      fi
      waited=$(( t_now - wait_since ))
      if [ "$waited" -lt "$MACMINI_WAIT_SEC" ] && ! in_tone_window && macmini_reachable; then
        log "held: the Mac mini is up but not serving our model yet — waiting ${waited}s for the keeper to hand over"
        exit 0
      fi
      # No model after all: give the lease back, or a lane that cannot work
      # would hold the local model hostage for the whole lease.
      lease_release_if_mine
      log "decision: no model — the pool is exhausted and the Mac mini is unavailable"
      esc "no-model" "the mjolnir $LANE lane has NO model: the MiniMax pool is exhausted and the Mac mini is unavailable (Tone's window, or the model is not resident). The lane is parked, not dead."
      exit 0
    fi ;;
  2)
    # The quota is unreadable: fail closed and park. BUT if the lane is on
    # the Mac mini inside Tone's window, parking alone would leave it
    # talking to Tone's GPU - so the route still moves off the box first.
    if [ "$TONE_EVICT" = "1" ]; then
      log "decision: quota UNREADABLE — leaving the Mac mini (Tone's window) and parking"
    else
      log "decision: quota UNREADABLE — not prompting (fail closed)"
      esc "quota-unreadable" "the pool quota behind the mjolnir $LANE lane could not be read — the lane is parked"
      exit 0
    fi ;;
esac

# The pool has no such limit - give the lease back if this lane had it.
if [ "$NEW_ROUTE" = "pool" ] || [ "$NEW_ROUTE" = "pool-a" ]; then
  lease_release_if_mine
fi

# The wait is over: the handover branch above exits on its own, so reaching
# here means this lane is not waiting for the Mac mini any more.
[ "$DRYRUN" = "1" ] || rm -f "$WAIT_FILE" 2>/dev/null || true

if [ "$NEW_ROUTE" != "$CUR_ROUTE" ]; then
  if [ "$STATUS" = "working" ]; then
    # A turn in flight is allowed to finish. The endpoint cannot change under
    # a live client, so the switch happens at the next rotation point.
    #
    # BUT the wait must be BOUNDED. On 2026-12-31 the art lane sat on the
    # Mac mini from 00:37; at 08:01 Tone's window opened and the watchdog
    # correctly wanted the lane off it, but the agent was mid-turn, so the
    # switch was deferred every tick for 54 minutes - 51 requests into
    # Tone's GPU while the lane kept saying "waiting". "Waiting" is only
    # honest if it ends: after the grace expires the lane is rotated off
    # the box, because a turn in flight is worth abandoning rather than
    # one more second of contention against someone else's GPU.
    wait_since=$(cat "$SWITCH_WAIT_FILE" 2>/dev/null || echo 0)
    case "$wait_since" in (*[!0-9]*|"") wait_since=0 ;; esac
    t_now=$(now)
    if [ "$wait_since" -eq 0 ]; then
      wait_since=$t_now
      [ "$DRYRUN" = "1" ] || printf '%s' "$t_now" >"$SWITCH_WAIT_FILE" 2>/dev/null || true
    fi
    waited=$(( t_now - wait_since ))
    grace=$(macmini_grace)
    if [ "$waited" -lt "$grace" ]; then
      log "decision: the model route should be $NEW_ROUTE, but the agent is mid-turn — waiting ${waited}s of ${grace}s"
      exit 0
    fi
    log "decision: the model route should be $NEW_ROUTE and the agent has been mid-turn for ${waited}s (grace ${grace}s) — rotating it off now"
  fi
  log "decision: switching the model route $CUR_ROUTE -> $NEW_ROUTE"
  # A DRY RUN MUST TOUCH NOTHING - including the settings file. Writing it
  # would move the lane's model without rotating the agent that is using it.
  if [ "$DRYRUN" = "1" ]; then
    log "dryrun: would write the $NEW_ROUTE route settings and rotate the agent"
    exit 0
  fi
  if ! write_route_settings "$NEW_ROUTE"; then
    log "decision: could not write the $NEW_ROUTE route settings — not switching"
    esc "route-failed" "the mjolnir $LANE lane could not switch to the $NEW_ROUTE model route"
    lease_release_if_mine
    exit 0
  fi
  printf '%s' "$NEW_ROUTE" >"$ROUTE_FILE"
  [ "$DRYRUN" = "1" ] || rm -f "$SWITCH_WAIT_FILE" 2>/dev/null || true
  rotate_agent "model route $CUR_ROUTE -> $NEW_ROUTE"
  exit 0
fi

# The route is settled - there is nothing pending, so the next wait starts
# from zero rather than inheriting this one's clock.
[ "$DRYRUN" = "1" ] || rm -f "$SWITCH_WAIT_FILE" 2>/dev/null || true

# --- pick the next bead ------------------------------------------------------
# A bead is done when its scorecard is terminal on main or on its own branch.
#
# FETCH EVERY BRANCH, NOT JUST main. The bead's OWN BRANCH is one of the refs
# read below (origin/$branch), and the lane's standing push path is
# `git push git@github.com:... HEAD:refs/heads/<branch>` — HTTPS cannot
# authenticate a push, so the push goes out by URL, and a push by URL does NOT
# create the local refs/remotes/origin/<branch>. Fetching main alone left that
# ref unknown, so the scorecard read as unfinished and the bead was
# RE-DISPATCHED FOREVER (B29 was handed back three times, each time burning a
# whole context). One word here (no `main`) makes every branch visible.
# HTTPS FETCH works on this box; only PUSH is blocked.
git fetch -q origin 2>/dev/null || true

# The bead list comes from MAIN, not from the lane's working tree.
#
# The briefs and their scorecards live on main, and a lane parked on an old
# branch carries an OLD queue. The picker used `ls queue/b*.md` in the
# worktree, so a bead that landed on main after the lane branched was
# INVISIBLE - and the lane sat idle with an empty queue while main moved
# on. That is a deadlock with no alarm: the lane looked finished.
#
# Reading main fixes the picker. The AGENT still needs the brief on disk,
# so the prompt tells it to branch from origin/main - which brings main's
# content into the worktree, and the next tick sees the new queue anyway.
BRIEF_REF="origin/main"
brief_read() { git show "$BRIEF_REF:$1" 2>/dev/null; }

# The predicate lives in scorecard-done.sh so a test can run the SAME code
# the picker runs: DONE = every row PASS/MANUAL, OR a closed terminal
# failure (Status failed + Verdict ☑ failed + a recorded 40-hex Merge sha).
# A bare FAIL row still keeps the bead open; a merged terminal FAIL (B39)
# is finished and must not be re-dispatched forever.
scorecard_done() {
  local ref="$1" path="$2"
  local content
  content=$(git show "$ref:$path" 2>/dev/null) || return 1
  [ -n "$content" ] || return 1
  printf '%s\n' "$content" | "$WATCHDOG_DIR/scorecard-done.sh"
}

# A bead's scorecard is FOUND BY ITS BEAD ID, NOT BY ITS PATH. The scorecard's
# file name carries its queue INDEX, so reordering the queue renames every
# scorecard after it - and a path-keyed lookup then finds nothing on a ref
# whose numbering differs (main, the branch, the agent's own branch), reads
# the finished bead as unfinished, and re-dispatches it. The ID is the bead's
# identity; the index is where it happens to sit this week.
# The PATH of the scorecard in this ref that carries THIS bead's id, or
# nothing when this ref has no card for the bead. Split out from
# scorecard_done_by_id so a caller can tell "this ref has no card" from
# "this ref has a card and it is not terminal" - the two are different
# questions, and bead_done needs both.
scorecard_path_by_id() {
  local ref="$1" bead="$2"
  # find the scorecard in this ref that carries THIS bead's id
  local candidate
  # core.quotePath=false: a path with a non-ASCII character (the B09 brief's
  # "massé") is quoted by git ls-tree, and the QUOTED name is not a path
  # git show can open - so the lookup silently found nothing and the bead
  # read as unfinished.
  candidate=$(git -c core.quotePath=false ls-tree -r --name-only "$ref" queue/scorecards/ 2>/dev/null \
    | while read -r f; do
        if git show "$ref:$f" 2>/dev/null | grep -qE "^bead:[[:space:]]*$bead[[:space:]]*$"; then
          echo "$f"; break
        fi
      done)
  [ -n "$candidate" ] || return 1
  printf '%s\n' "$candidate"
}

scorecard_done_by_id() {
  local ref="$1" bead="$2" candidate
  candidate=$(scorecard_path_by_id "$ref" "$bead") || return 1
  scorecard_done "$ref" "$candidate"
}

# A bead is DONE when its scorecard is terminal (all-PASS, or a closed
# terminal failure with its merge sha).
#
# MAIN IS AUTHORITATIVE for a bead main has a card for. A branch's copy of
# the same card is an OLDER snapshot of it: the branch was cut before the
# card changed, so its all-PASS rows are a verdict Kyle has since
# reversed. Reading "terminal on ANY branch" therefore lets a stale
# snapshot outvote the current one - which is exactly what happened to
# B40 (reopened 2026-12-28 with criterion 3 unchecked, while seven
# branches still carried the older all-PASS copy), so a bead Kyle
# deliberately reopened read as finished and was never re-dispatched.
#
# A branch still speaks for a bead MAIN HAS NO CARD FOR. That case is real:
# a lane's own branch is pushed by URL (HTTPS cannot authenticate a push,
# and a push by URL does NOT create refs/remotes/origin/<branch>), so a
# scorecard read only from main and lane/stack reads a FINISHED bead as
# unfinished and re-dispatches it forever.
#
# Blast radius, measured over all 199 refs x 98 scorecards: exactly ONE
# bead flips (B40: done -> not-done). No other bead's verdict changes.
all_refs() {
  printf '%s\n' origin/main origin/lane/stack
  git for-each-ref --format='%(refname:short)' refs/remotes/origin/ 2>/dev/null
}

bead_done() {
  local bead="$1" ref card
  # main's card decides, when main has one.
  card=$(scorecard_path_by_id origin/main "$bead") && {
    scorecard_done origin/main "$card" && return 0
    return 1
  }
  # main has no card for this bead: any branch may carry the finished one.
  for ref in $(all_refs); do
    [ "$ref" = origin/main ] && continue
    scorecard_done_by_id "$ref" "$bead" && return 0
  done
  return 1
}

# The bead's own branch: feat/<lowercase id>-<slug>
bead_branch() {
  local bead="$1" bname="$2"
  printf 'feat/%s-%s' "$(printf '%s' "$bead" | tr '[:upper:]' '[:lower:]')" "${bname#*-}"
}

# `**Lane:** logic` - only the lane's own beads.
bead_lane() {
  brief_read "$1" | head -8 | grep -oE '\*\*Lane:\*\*[[:space:]]*[a-z]+' | head -1 | grep -oE '[a-z]+$'
}

# `**Depends on:** B10, B11` - the list of bead ids this bead waits on.
bead_deps() {
  brief_read "$1" | head -8 | grep -oE '\*\*Depends on:\*\*.*' | head -1 \
    | sed 's/.*\*\*Depends on:\*\*//' | tr ',' ' '
}

NEXT_BRIEF=""; NEXT_SC=""; NEXT_BEAD=""; NEXT_BNAME=""; NEXT_BRANCH=""; BLOCKED_BY=""; BLOCKED_DEPS=""
for brief in $(git -c core.quotePath=false ls-tree -r --name-only "$BRIEF_REF" queue/ 2>/dev/null \
    | grep -E '^queue/b[0-9].*\.md$' | sort); do
  bname=$(basename "$brief" .md)
  sc="queue/scorecards/${bname}-scorecard.md"
  bead=$(brief_read "$brief" | head -1 | awk '{print $2}')
  branch=$(bead_branch "$bead" "$bname")
  [ "$(bead_lane "$brief")" = "$LANE" ] || continue
  if bead_done "$bead"; then continue; fi
  # Dependencies may live in ANOTHER lane, so they are checked across every
  # branch, not just this lane's.
  unmet=""
  for dep in $(bead_deps "$brief" | tr ' ' '\n' | grep -E '^B[0-9]+$' | sort -u); do
    bead_done "$dep" || unmet="$unmet $dep"
  done
  if [ -n "$unmet" ]; then
    log "held: bead $bead is waiting on$unmet"
    # Remember it: a lane whose beads are all BLOCKED is not a lane that is
    # done. It is a lane waiting on another lane.
    BLOCKED_BY="$BLOCKED_BY $bead"
    BLOCKED_DEPS="$BLOCKED_DEPS $bead:$unmet"
    continue
  fi
  NEXT_BRIEF="$brief"; NEXT_SC="$sc"; NEXT_BEAD="$bead"; NEXT_BNAME="$bname"; NEXT_BRANCH="$branch"; break
done

# B143: the rotation itself still waits for work - a lane with no bead has
# nothing to spend a model spin-up on - but the DIFFERENCE is logged above on
# every decision line via pairing_note().

if [ -z "$NEXT_BRIEF" ]; then
  # Nothing to prompt for: this lane will not talk to the local model, so it
  # must not hold the lease against a lane that does have work.
  lease_release_if_mine
  # A lane whose beads are all DEPENDENCY-BLOCKED is not finished - it is
  # waiting on another lane. Saying "every bead is all-PASS" is a lie that
  # sends a human looking for work that is already done, and hides the real
  # blocker: the lane the beads are waiting on.
  if [ -n "$BLOCKED_BY" ]; then
    log "decision: status=${STATUS:-none} age=${AGE}s busy=${BUSY} action=queue-blocked pane=$PANE blocked=[$BLOCKED_BY]"
    printf '%s' "$(now)" >"$STATE_DIR/queue_empty_since"
    if [ -f "$STATE_DIR/reported_queue_blocked" ]; then exit 0; fi
    printf '%s' "$(now)" >"$STATE_DIR/reported_queue_blocked"
    esc "queue-blocked" "the mjolnir $LANE lane has no runnable bead: every $LANE bead is waiting on another lane's work — blocked beads:$BLOCKED_BY, and what they wait for:$BLOCKED_DEPS. It resumes by itself when those land."
    exit 0
  fi
  log "decision: status=${STATUS:-none} age=${AGE}s busy=${BUSY} action=queue-empty pane=$PANE"
  printf '%s' "$(now)" >"$STATE_DIR/queue_empty_since"
  # 3 consecutive empty ticks (3 minutes) => report once, then stay quiet
  if [ -f "$STATE_DIR/reported_queue_empty" ]; then exit 0; fi
  printf '%s' "$(now)" >"$STATE_DIR/reported_queue_empty"
  log "queue empty for the $LANE lane — every $LANE bead's scorecard is terminal"
  exit 0
fi
rm -f "$STATE_DIR/reported_queue_empty"

log "decision: status=${STATUS:-none} age=${AGE}s busy=${BUSY} next=$(basename "$NEXT_BRIEF") pane=$PANE"

# --- act ---------------------------------------------------------------------
case "$STATUS" in
  working)
    # A turn in flight against the local model: keep the lease alive.
    lock_held_by_me && lock_refresh
    if [ "$AGE" -gt "$STALL_SEC" ]; then
      log "ESCALATE[stall] status=working but the session file has not grown for ${AGE}s"
      esc "stall" "the mjolnir $LANE agent looks wedged (no session growth for ${AGE}s) — it needs a look"
    fi
    exit 0
    ;;

  blocked)
    esc "blocked" "the mjolnir $LANE agent is BLOCKED on a prompt it cannot answer — it needs a human"
    lease_release_if_mine
    exit 0
    ;;

  unknown|"")
    # No live agent in the pane. Start one and let the next tick prompt it.
    log "action: no live agent in $PANE — starting one"
    if [ "$DRYRUN" = "1" ]; then
      log "dryrun: would start the agent in $PANE"; exit 0
    fi
    for attempt in 1 2 3; do
      if start_agent; then
        log "started the $AGENT_KIND agent in $PANE (attempt $attempt)"
        break
      fi
      sleep 6
    done
    exit 0
    ;;
esac

# The harness the lane WANTS is not always the harness RUNNING in the pane.
# The pairing can change under a live agent - the policy file moved - and the
# pane keeps its old agent until something rotates it. A lane that prompts
# the wrong harness reads the wrong session file: it cannot see a truncated
# turn, cannot see the turn end, and cannot prove the prompt landed. It just
# escalates, every tick, forever.
#
# So the pane's agent kind is compared with the resolved one, and a mismatch
# is a ROTATION POINT - the same moment a route change uses. A turn in flight
# is never killed for this: the working branch above returns first, so the
# rotation happens when the agent goes quiet.
if [ -n "$AGENT_RUNNING" ] && [ "$AGENT_RUNNING" != "$AGENT_KIND" ]; then
  log "decision: the pane is running a $AGENT_RUNNING agent and the lane wants $AGENT_KIND — rotating onto it"
  if [ "$DRYRUN" != "1" ]; then rotate_agent "harness $AGENT_RUNNING -> $AGENT_KIND"; fi
  printf '%s' "$(now)" >"$STATE_DIR/last_prompt_at"
  exit 0
fi

# idle / done: re-prompt, but only after the settle window and the min-gap
if [ "$AGE" -lt "$SETTLE_SEC" ]; then
  log "held: age=${AGE}s < settle ${SETTLE_SEC}s"
  # The agent is quiet, not talking: give the lease back so a lane with work
  # can use the local model while this one waits out its settle window.
  lease_release_if_mine
  exit 0
fi
LAST=$(cat "$STATE_DIR/last_prompt_at" 2>/dev/null || echo 0)
if [ $(( $(now) - LAST )) -lt "$MIN_GAP_SEC" ]; then
  log "held: min-gap not reached"
  lease_release_if_mine
  exit 0
fi

# Gate 1: a truncated turn is a FAILED turn. Rotate and re-prompt the SAME bead
# (the queue pick above already resolves to the first non-terminal bead).
if [ "$LAST_STOP" = "max_tokens" ] && [ "$LAST_TEXT" -eq 0 ]; then
  log "decision: the last turn was TRUNCATED (stop_reason=max_tokens, no visible output) — rotating, not advancing"
  if [ "$DRYRUN" != "1" ]; then rotate_agent "truncated turn"; fi
  printf '%s' "$(now)" >"$STATE_DIR/last_prompt_at"
  exit 0
fi

# Gate 2: a new bead means a new context. The lane's contract is one bead per
# session, so the institutional memory (progress.txt) carries across.
LAST_BEAD=$(cat "$STATE_DIR/last_bead" 2>/dev/null || echo "")
if [ -n "$LAST_BEAD" ] && [ "$LAST_BEAD" != "$NEXT_BRIEF" ]; then
  log "decision: the bead changed ($LAST_BEAD -> $(basename "$NEXT_BRIEF")) — rotating to a fresh context"
  if [ "$DRYRUN" != "1" ]; then rotate_agent "bead boundary"; fi
  # Record the boundary as CROSSED. Without this the next tick sees the same
  # mismatch and rotates again, forever, and the lane never gets prompted.
  printf '%s' "$NEXT_BRIEF" >"$STATE_DIR/last_bead"
  printf '%s' "$(now)" >"$STATE_DIR/last_prompt_at"
  exit 0
fi

# Gate 3: a context that has grown past the prefill ceiling is worth rotating
# even mid-bead — it is the thing that makes M3's thinking run away.
if [ "$PROMPT_TOKENS" -gt "$PREFILL_CEILING" ]; then
  log "decision: the prompt is ${PROMPT_TOKENS} tokens (ceiling ${PREFILL_CEILING}) — rotating"
  if [ "$DRYRUN" != "1" ]; then rotate_agent "prompt bloat (${PROMPT_TOKENS} tokens)"; fi
  printf '%s' "$(now)" >"$STATE_DIR/last_prompt_at"
  exit 0
fi

# The harness gets one extra line in the prompt, because its SYSTEM prompt
# is not Claude Code's. Pi's system prompt is four tools and a sentence, so
# the lane's contract - do the WHOLE bead in this turn, do not stop to ask -
# has to be stated in the user's prompt, where it outranks the harness's own
# guidance. (This is the same lever as the codex lazy-stop fix: the system
# prompt is a knob, and the user prompt is the one that works.)
HARNESS_PROMPT_TAIL=""
case "$AGENT_KIND" in
  pi) HARNESS_PROMPT_TAIL=" Use your bash tool for git and your edit tool for files. Do the WHOLE bead in this turn - branch, edit, gate, commit, open the PR, merge it, record the sha, sync the watchdog, take the next bead - and do not stop to ask or to summarise. If a step fails, fix it and carry on; only a decision you cannot make is worth a sentence in the scorecard." ;;
esac

PROMPT="Next bead ($LANE lane): $NEXT_BRIEF

Read that brief ONCE - it may not be on disk in your worktree yet, because your branch is older than main; read it with 'git show origin/main:$NEXT_BRIEF' if 'cat $NEXT_BRIEF' fails. Start your branch from main, not from your current HEAD: 'git fetch -q origin && git checkout -b $NEXT_BRANCH origin/main' - a branch that starts from an old HEAD carries an old queue and the next bead never arrives. Then read queue/STANDING-RULES.md once, then read the '## Codebase Patterns' section of $REPO/progress.txt. Then do exactly that bead — one bead, one branch (feat/<bead-id>-<slug>), one PR, and the scorecard $NEXT_SC updated in the same commit as the code. The gate is ./scripts/gate.sh and it must be green. You own the $LANE lane only: do not touch another lane's files.

You have MERGE AUTHORITY for this repo (Kyle's delegation, 2026-12-28). When the gate is green at your PR's head sha, merge your OWN PR — and only your own — with a merge commit, record the merge sha in the scorecard, run ./scripts/sync-watchdog.sh so the deployed watchdog matches main (the cron runs the deployed copy, and the gate's watchdog-drift stage compares it with main's), and start the NEXT bead yourself. Do not stop and wait for a prompt. Never merge anyone else's PR, never merge with admin, never force-push, never approve your own PR to clear a review gate, and never ask a question: if an acceptance criterion cannot be met, decide it, write the reason into the scorecard, and carry on. If your context was compacted and you no longer have the brief, read $NEXT_BRIEF ONCE before starting.$HARNESS_PROMPT_TAIL"

if [ "$DRYRUN" = "1" ]; then
  log "dryrun: would prompt $PANE with the pointer to $(basename "$NEXT_BRIEF")"; exit 0
fi

PRE_SIZE=$SESS_SIZE
OUT=$(herdr agent prompt "$PANE" "$PROMPT" 2>&1)
if printf '%s' "$OUT" | grep -qE 'agent_not_ready|agent_blocked|agent_prompt_stalled'; then
  log "prompt rejected: $OUT"
  esc "prompt-rejected" "the mjolnir $LANE agent rejected the prompt ($OUT)"
  exit 0
fi
printf '%s' "$(now)" >"$STATE_DIR/last_prompt_at"
printf '%s' "$NEXT_BRIEF" >"$STATE_DIR/last_bead"

# PROVE delivery: the session file must GROW (herdr says "prompted" when the
# text is only TYPED into the composer).
GROWN=0
NOW_STATUS="$STATUS"
for _ in $(seq 1 "$DELIVER_WAIT"); do
  sleep 1
  NEW=$(stat -c %s "$SESS_FILE" 2>/dev/null || echo 0)
  if [ "$NEW" -gt "$PRE_SIZE" ]; then GROWN=1; break; fi
  # A turn in flight is delivery evidence too: the session file only grows
  # when the first call COMPLETES, so on a slow prefill the status flips
  # first. Waiting for the file alone reports a healthy turn as undelivered.
  NOW_STATUS=$(herdr agent list 2>/dev/null | jq -r --arg w "$WS_ID" \
    '.result.agents[]? | select(.workspace_id==$w) | .agent_status' | head -1)
  if [ "$NOW_STATUS" = "working" ]; then GROWN=2; break; fi
done
if [ "$GROWN" != "0" ]; then
  log "action=prompt delivered (session $PRE_SIZE -> $(stat -c %s "$SESS_FILE" 2>/dev/null || echo 0) bytes, status=$NOW_STATUS) bead=$(basename "$NEXT_BRIEF")"
else
  log "action=prompt NOT delivered (session did not grow in ${DELIVER_WAIT}s, status still $NOW_STATUS)"
  esc "not-delivered" "the prompt to the mjolnir $LANE agent did not land within ${DELIVER_WAIT}s — the composer may be wedged"
fi
exit 0
