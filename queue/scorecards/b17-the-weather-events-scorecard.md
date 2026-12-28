# B17 scorecard — the weather events

**Bead:** `queue/b17-the-weather-events.md`
bead: B17
**Lane:** logic · **Tier:** 3 · **Depends on:** B16
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | all seven effects are present under our names, and the four extra slots stay unnamed: a test asserts the exported effect set contains exactly Beacon, Cyclone, Arc, Gale, Warden, Nightsong and Umbra, that each maps to the original's protocol bit position (13, 14, 15, 16, 17, 18, 19), that the four unnamed slots are present at bits 20–23 with no name attached, and that no original effect name appears anywhere in the export | ☐ | |
| 2 | the effect set is enabled by a bitmask: a test asserts a mask with a single bit set enables exactly that effect, that a mask with several bits set enables exactly those, and that a mask with no effect bits set enables none | ☐ | |
| 3 | Nightsong heals 8 % of max HP and that is a fact: a test asserts the heal applied is exactly 0.08 × the mobile's maximum HP (rounded down, as integers), that it never exceeds max HP, and that spec.md §8.3 carries the Moon row with the Verdict `fact` | ☐ | |
| 4 | a weather round is 2 total turns and the forecast shows 4 entries: a test asserts the exported round length is 2 turns, that after a new round begins the forecast holds exactly 4 entries with the active one first, and that the three after it are the forecast | ☐ | |
| 5 | weights are per map and a new type wipes the others: a test asserts that asking for the weights of map A returns that map's weights and that map B's differ, and that activating a new effect deactivates the previous one — exactly one effect is active at a time | ☐ | |
| 6 | the round machinery is labelled: a test asserts spec.md §8.4's rows for the round length, the forecast length, the per-map weights and the "a new type wipes the others" rule each carry the Verdict `adaptation` | ☐ | |
| 7 | the randomisation is seeded, not global: a test asserts the same seed produces the same effect choice on two runs, that `shared/weather.js` contains no `Math.random()` and no `Date.now()`, and that the PRNG is passed in | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
