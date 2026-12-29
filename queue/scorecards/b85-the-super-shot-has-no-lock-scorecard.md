# B85 scorecard — the super shot has no lock

**Bead:** `queue/b85-the-super-shot-has-no-lock.md`
bead: B85
**Lane:** logic · **Depends on:** B43, B11

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | firing an SS locks the shooter out of firing for their next 4 OWN turns — the lock counts the shooter's own turns, not the round |  |  |
| 2 | the lock is visible to the shooter and to the other player |  |  |
| 3 | the lock releases after the fourth own turn and the shooter can fire normally again |  |  |
| 4 | the lock does not stop the player being hit, moving, or using an item |  |  |
| 5 | the SS shot itself does what the spec says it does (its damage, its cost, its projectile) |  |  |
| 6 | a test fires an SS and asserts the lock is set, counts down over four own turns, and releases |  |  |
| 7 | the conformance matrix's §6 cells report zero violations |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
