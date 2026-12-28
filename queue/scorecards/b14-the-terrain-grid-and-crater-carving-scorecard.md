# B14 scorecard — the terrain grid and crater carving

**Bead:** `queue/b14-the-terrain-grid-and-crater-carving.md`
bead: B14
**Lane:** logic · **Tier:** 2 · **Depends on:** B10, B13
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the terrain is a grid with a defined cell size and bounds, and a carve removes the cells it covers: a test asserts the grid dimensions are fixed and exported, and that a crater centred on a cell removes that cell and its neighbours within the radius while cells beyond the radius are untouched | ☐ | |
| 2 | the carve is deterministic and server-authoritative: a test asserts the same impact point and radius produce byte-identical terrain twice, that the carve takes the seed it is given and never calls `Math.random()`, and that no `Date.now()` appears in `shared/terrain.js` | ☐ | |
| 3 | the carve is labelled as an adaptation and points at the open item: a test asserts `docs/thors-hammer-1to1/spec.md` §9 now carries a row for the carving algorithm whose Verdict is `adaptation` and whose text names unknowns.md U1 as the thing that will replace it | ☐ | |
| 4 | each side has 8 spawn slots and every slot carries `x_min`, `x_max` and `y`: a test asserts 8 slots per side, that `x_min ≤ x_max` on every slot, that `y` is a finite number on every slot, and that the slots are exported by the module | ☐ | |
| 5 | there are four position modes and a small-mode variant below a player threshold: a test asserts the exported mode list has exactly four entries (even/spread, mix, random and the fourth as named in the module), that the random mode is deterministic given a seed, and that below the player threshold the small-mode variant is selected while at or above it the normal mode is | ☐ | |
| 6 | position assignment is deterministic given a seed: a test asserts the same seed and the same player count produce the same placement on two runs, and that a different seed produces a different placement in the random mode | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
