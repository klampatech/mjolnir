# B80 scorecard — the shot-type buttons do nothing

**Bead:** `queue/b80-the-shot-type-buttons-do-nothing.md`
bead: B80
**Lane:** art · **Depends on:** B57, B43

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | clicking `S2` or `SS` on the battle HUD changes the SELECTED shot type, and the aim widget's `data-shot` follows it |  |  |
| 2 | the shot the client sends to the server is the shot the player selected |  |  |
| 3 | the selected shot type is shown as selected on the button |  |  |
| 4 | the aim CLAMP and the TRUE-ANGLE BAND follow the selected shot type, so switching to S2 changes what you may aim at |  |  |
| 5 | the false-angle penalty the client reports matches the selected shot type's band |  |  |
| 6 | the buttons are reachable by keyboard and show their cost |  |  |
| 7 | a test clicks each of the three buttons in a live match and asserts the aim widget's shot, the clamp and the shot the server resolved all follow |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
