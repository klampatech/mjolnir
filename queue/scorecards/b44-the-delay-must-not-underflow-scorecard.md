# B44 scorecard — the delay must not underflow

**Bead:** `queue/b44-the-delay-must-not-underflow.md`
**Lane:** logic

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the delay never goes below zero: a shot costing more cells than the player has leaves the delay at 0 | | |
| 2 | the delay is always a non-negative integer below 2^32 at every point in the turn queue | | |
| 3 | the turn order still follows the rules: the lower cell count fires first, and a player at 0 cells does not starve | | |
| 4 | the HUD renders the server's delay verbatim and computes none of its own | | |
| 5 | a real browser plays a shot and the HUD's delay is a sane number afterwards, with zero console errors | | |
| 6 | `./scripts/gate.sh` is green | | |

**The bug being fixed, measured:** firing a shot moved the HUD's delay
from 520 to **4294967295** (2^32 − 1) — the cell count went negative and
wrapped in an unsigned 32-bit word.
