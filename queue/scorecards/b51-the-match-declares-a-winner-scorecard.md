# B51 scorecard — the-match-declares-a-winner

**Bead:** `queue/b51-the-match-declares-a-winner.md`
**Lane:** logic · **Filed by:** B50 (the playtest sweep)

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | when a combatant reaches 0 HP and no living opponent remains, the server declares the winner and emits a `result` frame (winner, score, gold) | | |
| 2 | the turn queue stops and the results screen is reached from the server's `result` event (client side already wired — B47 #5) | | |
| 3 | the victory rule cites its provenance (`shared/damage.js` `winnerOf`, last-standing); no invented rule | | |
| 4 | the gate is green | | |

**The gap being closed:** `server/server.js` never calls `winnerOf` and never emits a `result` frame, so a match is never decided and the results screen is never reached live (B50 #1/#7/#17/#18/#31).