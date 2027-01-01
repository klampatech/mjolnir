# B143 — the lane's log says which harness it runs on

**Lane:** infra · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b143-the-lane-log-says-which-harness-it-runs-on-scorecard.md`
**Filed by:** Evo, 2027-01-01, while canarying the house pairing on the lanes.

## The gap

The lanes take their harness and model from the house policy
(`~/.hermes/harness-pairings.yaml`), and the watchdog resolves that pairing
every tick. But the log only says so on **one** of its decision lines:

```
decision: status=idle age=46s busy=0 next=b143-....md pane=wXF:p1 harness=pi model=DeepSeek-Flash effort=high route=pool-a
```

Every **early exit** writes a different decision line, and none of them carry
the pairing:

```
decision: status=done age=46s busy=0 action=queue-empty pane=wXF:p1
decision: status=working age=421s busy=1 action=queue-empty pane=wXF:p1
```

So the state you actually want to read the log for — a lane that is **idle,
with an empty queue** — is the one state whose log line does not say which
harness it is on.

## Why that matters here

The pairing is now policy-driven, so the harness can change under a lane
without a code change. When it does, the lane's pane keeps running the old
harness until the watchdog rotates it — and the rotation happens **after**
the queue-empty branch returns, so a lane with **no work** stays on the old
harness, indefinitely, and says nothing about it.

The change is then invisible: the log looks healthy, the lane looks idle,
and nothing tells an operator that the lane is one policy move away from a
harness it should no longer be on. The first sign is a rotation — which
kills the pane's agent — at the moment a bead lands.

## What the bead must fix

1. **Every decision line names the pairing**: the harness, the model, the
   effort and the route. A line that says `decision:` and does not say what
   the lane is running is the bug.
2. **A harness mismatch is visible on every tick**, including with an empty
   queue: the log must say that the pane is running one harness and the
   lane wants another, and that the rotation waits for work. The rotation
   itself does not have to happen while the queue is empty — a lane with no
   bead has nothing to spend a model spin-up on — but the **difference must
   not be invisible**.
3. **Proven behaviourally**, through the same simulation harness the
   watchdog's other tests use (`tests/watchdog-sim-harness.mjs`): run the
   real watchdog in the empty-queue state and read what it logged. A
   test that greps the source for a string is not a proof that the lane
   says it.

## Constraints

- The **art** and **logic** lanes are pinned to Claude Code while the
  **infra** lane canaries the policy's pairing. This bead must not change
  any lane's pinning.
- No lane's queue, scorecard or bar membership changes.
