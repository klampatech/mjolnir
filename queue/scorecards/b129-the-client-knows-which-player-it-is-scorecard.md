# B129 scorecard — the client knows which player it is, and the controls are live only on your turn

**Bead:** `queue/b129-the-client-knows-which-player-it-is.md`
bead: B129

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the server tells each client its own player id, and the client knows it without guessing (the id comes from the room/join state, never from a slot index) | FAIL | not yet implemented |
| 2 | the aim widget and the Fire button are **disabled or plainly marked as not yours** whenever the current turn is another player's, and they are live on your turn | FAIL | not yet implemented |
| 3 | the turn-order roster marks the local player — a visible "you" affordance — so the HUD never leaves it ambiguous | FAIL | not yet implemented |
| 4 | a real two-browser session proves it: with two clients in one match, a client whose turn it is NOT cannot move its aim or fire, and the other client's controls are live | FAIL | not yet implemented |
| 5 | the whole flow is proved end to end by B137's two-browser match, not by a single-client simulation | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
