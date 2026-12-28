# B15 scorecard — damage, death and victory

**Bead:** `queue/b15-damage-death-and-victory.md`
bead: B15
**Lane:** logic · **Tier:** 3 · **Depends on:** B14, B11
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | HP, shield and shield-regeneration come from the data module, not from constants: a test asserts that for all 16 mobiles the module's HP equals the table's HP (700–1200), the shield equals the table's shield and the regeneration rate equals the table's rate, and that a mobile with shield 0 cannot regenerate | ☐ | |
| 2 | damage falls off with distance from the blast: a test asserts a blast centred on a mobile does more damage than the same blast at twice the distance, that damage at the blast radius's edge is no greater than damage at the centre, and that damage beyond the blast radius is exactly zero | ☐ | |
| 3 | the false-angle multiplier is applied and it is ours: a test asserts a shot inside the mobile's true-angle band (from `shared/aim.js`) does full damage while the same shot outside the band does less, and that the multiplier constant lives in the module's single labelled constants block and is marked `ours` in spec.md §10 | ☐ | |
| 4 | the fall rule kills a mobile that leaves the terrain: a test asserts a mobile that falls below the terrain floor takes fall damage scaled by its fall distance, and that a mobile whose HP reaches zero is removed from play | ☐ | |
| 5 | the death condition and the victory condition are implemented and labelled: a test asserts a mobile at HP ≤ 0 is dead and out of the match, that the last mobile standing is the winner, and that spec.md §10's rows for the damage formula, the fall rule, the death condition, sudden death and the victory condition all carry the Verdict `ours` | ☐ | |
| 6 | sudden death engages and is labelled: a test asserts that when the match reaches its turn limit with both sides alive, sudden death begins and applies a stated effect (the constant is in the same labelled block), and that the sudden-death row in spec.md §10 is `ours` | ☐ | |
| 7 | the constants can be swapped in one place: a test asserts the module exports a single constants object holding the damage formula's constants, the false-angle multiplier, the fall damage factors, the death threshold and the victory rule, and that no other module-level literal in the file duplicates those values | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
