# B49 scorecard — online-multiplayer

**Bead:** `queue/b49-online-multiplayer.md`
**Lane:** logic

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | two clients share a room: each roster shows both players | | |
| 2 | the turn alternates and each turn belongs to the right player | | |
| 3 | the shot is shared: player B's browser shows the crater, the damage and the advanced turn, from the server's message | | |
| 4 | a forged shot is refused: an out-of-range angle and an out-of-turn shot both change nothing | | |
| 5 | the client's authority is proven: nothing durable changes before the server's event commits | | |
| 6 | a departure is survivable: one browser closes mid-match and the other keeps a valid match | | |
| 7 | a reload is survivable: a client reloads mid-match and comes back into the same match | | |
| 8 | the whole path is asserted in a real browser with zero console errors, and the gate is green | | |

**The gap being closed:** the plumbing for a room exists, but two players taking turns against one authoritative server has never been proved end to end.
