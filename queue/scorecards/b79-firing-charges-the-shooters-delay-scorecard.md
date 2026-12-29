# B79 scorecard — firing charges the shooter's delay

**Bead:** `queue/b79-firing-charges-the-shooters-delay.md`
bead: B79
**Lane:** logic · **Depends on:** B11, B44, B43

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | firing ADDS the shot's cost to the shooter's accumulated delay, so the shooter falls DOWN the ascending turn order |  |  |
| 2 | the delay cell is the spec's formula: `10 x (base + ((400 - timer) / 20) x perSecond + shotCost + itemTerm)` — the `x 10` scale and the timer term are both present |  |  |
| 3 | the table's per-mobile `base` values are reconciled with the spec's 480-550 range, and the reconciliation is recorded in the spec |  |  |
| 4 | a turn that has been taken writes the `0xffffffff` consumed sentinel into the cell, and the sentinel sorts last so a player cannot act twice in a round |  |  |
| 5 | the turn order is re-sorted every tick, not once per turn |  |  |
| 6 | the sort PREVIEWS the pending shot: the shooter's pending-shot delay is added before the sort and removed after |  |  |
| 7 | a test fires a shot and asserts the shooter's delay went UP by the shot's cost and that the other player is now next in the order |  |  |
| 8 | a test asserts that in a two-player duel the turn alternates unless the delay arithmetic says otherwise |  |  |
| 9 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
