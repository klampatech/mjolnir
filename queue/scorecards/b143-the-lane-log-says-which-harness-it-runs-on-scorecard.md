# B143 scorecard — the lane's log says which harness it runs on

**Bead:** `queue/b143-the-lane-log-says-which-harness-it-runs-on.md`
bead: B143

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | every `decision:` line names the pairing — harness, model, effort and route | | |
| 2 | a harness mismatch is visible on every tick, including with an empty queue, and the log says the rotation waits for work | | |
| 3 | the proof is behavioural: the real watchdog runs in the simulation harness and its log is read | | |
| 4 | the art and logic lanes stay pinned to Claude Code, the infra lane stays on the policy's pairing, and no queue, scorecard or bar membership changes | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**
