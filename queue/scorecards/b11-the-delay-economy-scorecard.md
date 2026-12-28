# B11 scorecard — the delay economy

**Bead:** `queue/b11-the-delay-economy.md`
bead: B11
**Lane:** logic · **Tier:** 1 · **Depends on:** B10
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `delay = base + seconds × perSecond + shotCost + itemTerm` is computed by one exported function and matches the authoritative table: a test asserts, for all 16 mobiles × 3 shot types (48 rows), that `delay(typeId, shot, seconds = 0, itemTerm = 0)` equals the table's `presets[shot]` value, and that the same figure is reproducible by hand from `baseDelay` and `shotCost` | ☐ | |
| 2 | `perSecond` is 10 for every mobile except Carapace (typeId 11) at 12: a test asserts that one second of wait adds exactly 10 for all fifteen mobiles and exactly 12 for typeId 11 | ☐ | |
| 3 | the shot costs are the table's: a test asserts S1 is a flat 250 on all sixteen mobiles, that every S2 cost is one of 300, 340, 400, 440 and every SS cost is 800 or 840, and that the 840 super shots belong to exactly typeIds 13 and 14 | ☐ | |
| 4 | the sort swaps order entries and never delays: a test asserts that after a re-sort the delay array is deep-equal to its input (same values, same order) while the order array is permuted, and that no delay cell was written by the sort | ☐ | |
| 5 | equal delays never swap: a test asserts the comparison is strictly less-than by fixture — two equal delays keep their existing relative order, and a sort that would move a later equal entry ahead of an earlier one does not | ☐ | |
| 6 | the order is re-sorted every tick, not once per turn: a test drives the loop across several ticks, changes one player's accumulated delay mid-turn, and asserts the order changes at the next tick rather than at a turn boundary | ☐ | |
| 7 | a consumed turn writes `0xffffffff` into that player's delay cell and the sort treats it as last: a test asserts the sentinel value is written on consumption and that the player sorts behind everyone with a finite delay | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
