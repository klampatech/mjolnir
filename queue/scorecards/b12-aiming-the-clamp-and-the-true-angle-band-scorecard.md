# B12 scorecard — aiming: the clamp and the true-angle band

**Bead:** `queue/b12-aiming-the-clamp-and-the-true-angle-band.md`
bead: B12
**Lane:** logic · **Tier:** 1 · **Depends on:** B10
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | all 48 bands are present and are the table's: a test asserts that for every mobile and every shot type (S1, S2, SS) the exported clamp and true-angle band equal the values in `tables/mobiles.json`, and that there are exactly 48 of each | ☐ | |
| 2 | the true band lies inside the clamp on every one of the 48: a test asserts `clamp.min ≤ band.min` and `band.max ≤ clamp.max` for all 48, and that no combination is excluded | ☐ | |
| 3 | where band equals clamp there is no false-angle penalty: a test asserts that for every mobile × shot where the two bands are equal, the exported penalty is exactly "none" and an in-band shot and an out-of-clamp shot are treated identically; and that where the band is narrower a penalty is defined | ☐ | |
| 4 | the two rear-facing mobiles are Antipode (typeId 2) and Backdraft (typeId 15), each with a 130–170 band on all three shot types: a test asserts the band values for those six combinations, that the `rearFacing` flag is set on exactly those two, and that no other mobile carries a band outside 0–180 | ☐ | |
| 5 | the native angle LUT quantises a velocity angle to a multiple of 3 degrees: a test asserts the exported quantiser returns a multiple of 3 for every input 0–179, and pins the specific values — 0 → 0, 2 → 3, 44 → 45, 46 → 45, 45 → 45 | ☐ | |
| 6 | the aim the game accepts is an integer in 0–180 and is checked against the mobile's clamp before it can be fired: a test asserts an out-of-range angle is rejected, an in-clamp-but-out-of-true angle is accepted with the penalty applied, and the value handed to the shot is an integer | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
