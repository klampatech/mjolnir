# B87 — the spawn slot table's y is stale

**Lane:** logic · **Tier:** 2 · **Depends on:** B68
**Scorecard:** `queue/scorecards/b87-the-spawn-slots-are-stale-and-the-mobiles-float-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the live frame and the conformance matrix.

## The gap

**B68 generated the terrain but did not regenerate the spawn slots that
sit on it.**

The spec's §9 row 7 says: *"Each side has 8 spawn slots, each with `x_min`,
`x_max`, `y`"*. The conformance matrix reports **11 violations of that row
— one for every map**: the slot table's `y` is **stale**.

The slots carry a `y` computed for the old flat slab (Hollow slot 0:
`y: 348`, slot 7: `y: 388`), but the generated profile put the surface at
row 43 (`y: 430`). `assignSpawnPositions()` recomputes the placement's `y`
from the new profile and **ignores the slot's `y`**, so the placement's `y`
and the slot's `y` now disagree for every map on every mode.

The x ranges are fine — the placements are inside their slots' `x_min..
x_max`. It is the `y` that is a lie: the table says a mobile stands at 348
and the terrain says 430.

(An earlier draft of this bead also claimed the mobiles float. It does not:
the mobile's anchor sits `MOBILE_GROUND_OFFSET` (12 px) above the surface
row by the sprite's own convention, and its feet rest on a solid cell. The
conformance check was measuring the wrong cell and has been corrected — a
harness that cries wolf is worth nothing.)
## What must be true

1. the spawn slot table's `y` is REGENERATED with the map's profile, so a placement's `y` equals its slot's `y` for every map, every mode and every player count
2. a mobile's anchor is ON the ground: the cell it stands in, or the cell its feet rest on, is solid terrain — measured with `isSolid`, not with the function that produced the value
3. `MOBILE_GROUND_OFFSET` is either used by the renderer to place the sprite's feet on the surface, or it is removed and the placement's `y` IS the surface row
4. the conformance matrix's §9 row 7 reports ZERO violations for all eleven maps
5. the test that checks the spawns checks them against the TERRAIN, not against the function that generated them — a value compared with its own generator is not a check
6. the gate is green

## Out of scope

the terrain's SHAPE — B68 owns that; this is what sits on it.
