# ops/ — how the lanes run

The bead lanes are driven by a watchdog script: a cron job ticks every
minute, the script finds the lane's agent, picks the next bead, prompts it,
and proves the prompt landed.

**The canonical copy of the watchdog lives here.** The deployed copies at
`~/.hermes/scripts/` are **symlinks** to this directory, so a fix cannot
drift between the repo and the running system.

| File | What it is |
|---|---|
| `watchdog/mjolnir-watchdog.sh` | the watchdog — one script, three lanes |
| `watchdog/mjolnir-logic-watchdog.sh` | wrapper: binds `MJOLNIR_LANE=logic` |
| `watchdog/mjolnir-art-watchdog.sh` | wrapper: binds `MJOLNIR_LANE=art` |
| `watchdog/mjolnir-infra-watchdog.sh` | wrapper: binds `MJOLNIR_LANE=infra` |

---

## The three pieces, and who makes them

| Piece | Where | Who |
|---|---|---|
| the script | `ops/watchdog/`, symlinked into `~/.hermes/scripts/` | **done** |
| the lane worktrees | `~/Development/mjolnir-lane-{logic,art,infra}` (git worktrees, branch `lane/<name>`) | **done** |
| the state dirs | `~/.hermes/state/mjolnir-{logic,art,infra}/` | created on first run |
| a **herdr workspace per lane** | a pane whose cwd is the lane worktree | **not done — needs a human** |
| a **cron job per lane** | `no_agent`, every 1m, `script: mjolnir-<lane>-watchdog.sh`, `deliver: local` | **not done — Kyle starts these** |

The script **escalates** until a herdr workspace holds the lane worktree.
That message is the whole of what it can say about it.

---

## What the watchdog does, per tick

1. Find the herdr workspace whose cwd is the lane's worktree. (By the
   worktree path, never by a hardcoded pane id.)
2. Read the agent's status and its session file — the ground truth.
3. Fetch every branch, and pick the lane's **first** bead whose scorecard is
   not terminal on any branch. Terminal means every numbered row is
   `PASS`/`MANUAL`, **or** the bead is a closed terminal failure — `Status:
   failed`, `Verdict: ☑ failed`, and a 40-hex `Merge sha` recorded (see
   `scorecard-done.sh`). A bare `FAIL` row still keeps the bead open; a
   merged terminal failure is done, or the picker re-dispatches it forever
   (the B39 loop, 2026-12-28).
4. Rotate the session if the bead changed, or if the prompt grew past the
   prefill ceiling.
5. Prompt the agent with a **pointer** to the bead's brief.
6. **Prove the prompt landed** — the session file must grow, or the status
   must flip to `working`.
7. Print **nothing** on stdout unless a human is needed.

---

## The two rules that are mjolnir's

The rest of the script is adapted from the sibling pool-game lane's
watchdog — the session resolution, the quota gate, the rotation ladder, the
stall detection and the delivery proof are that script's, kept because they
are hard-won.

**The lane filter.** A bead declares `**Lane:** logic|art|infra`. A lane
only ever picks up its own beads, so the three lanes never fight over a
file. The parallelism is in the lane ownership, not the headcount.

**The dependency gate.** A bead declares `**Depends on:** B10, B11`. It is
eligible only when every dependency's scorecard is all-PASS **on any
branch**, including a branch belonging to another lane. **A lane whose
dependency is unfinished WAITS — it does not skip ahead.** A bead built on
an unfinished dependency is a bead built on sand.

Verified: with B01 unticked, the art lane holds on B01 and the logic lane
holds on B00+B01, while the infra lane correctly falls back to B00.

---

## The scorecard needs its id line

Every scorecard carries a `bead: Bnn` line, and the watchdog finds a
scorecard **by that id, not by its path**.

A path-keyed lookup reads a finished bead as unfinished on any ref whose
numbering differs — main, the bead's own branch, the lane stack — and
re-dispatches it forever. The ID is the bead's identity; the index is
where it happens to sit this week. **Never remove that line.**

---

## A dry run must touch NOTHING

```bash
MJOLNIR_LANE=logic WW_DRYRUN=1 ~/.hermes/scripts/mjolnir-watchdog.sh
```

`WW_DRYRUN=1` means "decide and log, but touch nothing". It used to
deliver Discord messages anyway, which is how a test run escalated to a
human at 11:25 on 2026-12-28. The guard is now in `esc()`, and it comes
**after** the `local` declarations: under `set -u`, naming `$key` before it
is declared is an unbound-variable error that kills the script instead of
quieting it.

**A dry run is a test. A test that messages a human is not a dry run.**

---

## The merge posture — the lanes merge their OWN PRs

Kyle delegated merge authority for this repo on 2026-12-28: *"add mjolnir to
the merge gate approval so the agents can merge their own PRs going forward.
We can adjust this later once we're not iterating as quickly."*

The delegation has a bar, and the bar is this repo's own gate:

- `klampatech/mjolnir` is in the merge-gate allowlist
  (`MERGE_AFTER_CI_REPOS` and `MERGE_AFTER_LOCAL_CI_REPOS`).
- The green marker comes from `ops/local-ci/mjolnir-local-ci.sh`, which runs
  **`scripts/gate.sh` at the PR's exact head sha**, in a throwaway worktree,
  and writes `~/.hermes/state/mjolnir/local-ci/green/<sha>.green`.
- The marker is keyed by the **sha**, never by the PR number: a PR whose head
  moved has a different sha, so a stale green run cannot be reused.
  **Fail closed — no marker, no merge.**
- **No review is forged, and the agent never approves its own PR.** The
  delegation replaced the *human review* gate with the *local suite* gate.
  Every other repo keeps the default deny.

The agent merges **only its own PR**, only with a merge commit, only when the
gate is green at that head sha, and it records the merge sha in the
scorecard before starting the next bead.

---

## The model — DeepSeek-Flash, through the pool

`DeepSeek-Flash` is served by the **MiniMax key proxy** at
`http://127.0.0.1:8789/v1`, on the Anthropic wire as well as the OpenAI one.
The mjolnir lanes use their OWN proxy on `:8792` — a pool with **bucket A
only** (Kyle, 2026-12-30: *"Set the loop to only use the bucket A key
instead of draining both"*), so the loop spends one key and leaves bucket B
alone. `:8789` (both keys) stays for Evo, gbrain and the codex lane;
`:8790` is the squad's pool and `:8791` the codex lane's.
The model id is the **bare `DeepSeek-Flash`** — every versioned spelling
(`deepseek-v4.1-flash-1214`, `DeepSeek-Flash-4.1-1214`, …) returns HTTP 400
`unknown model`. `GET /v1/models` is the authority.

### The harness and the model are RESOLVED, not configured here

The lane's **harness** and **model** come from the **house policy**,
`~/.hermes/harness-pairings.yaml` — one file that answers "which harness
serves which class of work, and on which model". The lane is an
**autonomous lane**: a loop that takes a bead off a queue, implements it,
and takes the next one, one fresh context each. The policy pairs that class
with **Pi on DeepSeek-Flash**.

It used to be hardcoded to Claude Code on DeepSeek-Flash, which is
off-policy on **both** halves: Claude Code's pairing is MiniMax-M3.1-Flash
(it is kept for architecture and review), and DeepSeek-Flash's pairing is
Pi. So the lane was paying Claude Code's machinery to run the cheapest
model — and it drifted away from the defaults every time the defaults
changed, silently.

The policy file is read by the watchdog itself (`HARNESS_PAIRINGS`, default
`~/.hermes/harness-pairings.yaml`), so a change to the defaults moves the
lanes with no code change. Two overrides exist, for the canary and the
rollback:

- `MJOLNIR_HARNESS_TASK=<class>` — resolve a different class
  (`research`, `bulk-output`, `autonomous-lane`, `deep-coding`, …).
- `MJOLNIR_HARNESS=<harness>:<model>:<effort>` — pin the whole pairing.

### Where the lane's model is WRITTEN

The config is harness-shaped, and it is written **per lane**:

- **Claude Code** — `$REPO/.claude/settings.local.json`. Project settings
  win over the user's `~/.claude/settings.json`, and the user's env block
  overrides the shell environment — so this file, and only this file, moves
  the lane's model.
- **Pi** — `$STATE_DIR/agent/` — a per-lane agent directory holding
  `models.json`, `auth.json` and `settings.json`. Pi has no project
  settings file, and the directory is PER LANE: three lanes sharing one
  would share one provider config, one model and one session file.

Pi reports **no session id** to herdr (Claude Code does), so the watchdog
finds the lane's session file in that agent directory by the cwd the
session recorded. A watchdog that only knew Claude Code's shape would read
no output at all — which looks exactly like a lane that never speaks.

The global `~/.claude/settings.json` still says `MiniMax-M3`, because that
file is **shared**: changing it would move every Claude Code session on the
box, including Kyle's own. The lane overrides it in its own pane.

**Measured on DeepSeek-Flash (2026-12-28):** visible text comes back at
both 8 192 and 32 768 max tokens (446 and 403 visible characters, with
270 and 403 reasoning tokens) — so there is **no dead-turn risk** at the
lane's budget. The reasoning-effort knob is close to a **no-op** on this
model: it reasons heavily regardless, so "high reasoning" here is a property
of the model, not a dial.

**The pool is the real constraint.** `GET /v1/keys` shows the 5-hour
interval remaining per key. Three lanes burn it faster than one. When a key's
interval empties the proxy rotates to the other; when both are empty the
interval resets. Watch it live, not in the file.

---

## Changing the script

1. Edit it **here**, in `ops/watchdog/`.
2. `bash -n ops/watchdog/mjolnir-watchdog.sh` — it must parse.
3. The deployed copy is a **real file** (`~/.hermes/scripts/`), not a
   symlink — the cron runner refuses a path that escapes the scripts
   directory. Push it out with `bash scripts/sync-watchdog.sh`, **after** the
   merge lands: the deployed copy tracks `origin/main`.
4. `MJOLNIR_LANE=logic WW_DRYRUN=1 ~/.hermes/scripts/mjolnir-watchdog.sh`
   — and **check that it sent nothing**.

Step 4 is not optional. The first version of this script shipped with a
dry run that messaged Kyle.
