# B71 scorecard — you can move

**Bead:** `queue/b71-you-can-move.md`
bead: B71
**Lane:** logic · **Depends on:** B43, B16

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a player can move their mobile left and right during their own turn |  |  |
| 2 | movement costs **stamina**, not delay: the shooter's accumulated delay is unchanged by walking |  |  |
| 3 | the stamina cost and the per-mobile stamina budget come from the spec's tables; if the spec does not establish them, they are recorded as explicit adaptations |  |  |
| 4 | movement is a server-owned intent (`turn:move`): the client asks, the server decides, the client renders the server's answer |  |  |
| 5 | the client shows the stamina budget and the remaining stamina |  |  |
| 6 | the mobile cannot walk off the edge of the map or into solid ground |  |  |
| 7 | a test drives a real move through the server and asserts the position changed, the delay did not, and the stamina was charged |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
