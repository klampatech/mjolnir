# B82 scorecard — the turn timer never counts down

**Bead:** `queue/b82-the-turn-timer-never-counts-down.md`
bead: B82
**Lane:** art · **Depends on:** B57, B70

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the turn timer counts down from the turn window's length, once per second |  |  |
| 2 | it shows the warning state before the window expires |  |  |
| 3 | it RESETS to the full window when the turn passes |  |  |
| 4 | it shows the time left for the turn that is actually yours |  |  |
| 5 | a test watches a live turn and asserts the rendered countdown decreases and then resets on the new turn |  |  |
| 6 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
