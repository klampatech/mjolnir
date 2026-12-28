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
   not all-PASS on any branch.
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

## The merge posture

`klampatech/mjolnir` is **not** in the merge-gate allowlist, so the default
deny applies: the lane opens a PR and stops, and **Kyle merges**. The lanes
still self-advance, because the watchdog reads the scorecard on the bead's
own branch.

That is the right posture until Kyle says otherwise.

---

## Changing the script

1. Edit it **here**, in `ops/watchdog/`.
2. `bash -n ops/watchdog/mjolnir-watchdog.sh` — it must parse.
3. The deployed copy is a symlink; there is nothing to copy.
4. `MJOLNIR_LANE=logic WW_DRYRUN=1 ~/.hermes/scripts/mjolnir-watchdog.sh`
   — and **check that it sent nothing**.

Step 4 is not optional. The first version of this script shipped with a
dry run that messaged Kyle.
