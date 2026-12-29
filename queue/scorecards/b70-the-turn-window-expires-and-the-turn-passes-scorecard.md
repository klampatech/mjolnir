# B70 scorecard — the turn window expires and the turn passes

**Bead:** `queue/b70-the-turn-window-expires-and-the-turn-passes.md`
bead: B70
**Lane:** logic · **Depends on:** B43

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | when the turn window expires the SERVER passes the turn to the next player and tells both clients |  |  |
| 2 | the client shows the turn has passed — the active player changes and the other player's controls become live |  |  |
| 3 | the timeout cost is taken from the player who let the window expire, per the spec's U6 row; if the spec does not establish the cost, the cost is ZERO and that is recorded as an explicit adaptation, not a guess |  |  |
| 4 | the expired player's shot is NOT taken — no shot is fired on their behalf |  |  |
| 5 | a test drives a real turn to expiry (the server's own tick, no sleeping 20 s) and asserts the turn passed, the cost was charged, and no shot was fired |  |  |
| 6 | the expired turn does not end the match early — the match continues to the next player |  |  |
| 7 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
