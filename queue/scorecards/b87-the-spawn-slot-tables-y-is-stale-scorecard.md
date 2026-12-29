# B87 scorecard — the spawn slot table's y is stale

**Bead:** `queue/b87-the-spawn-slot-tables-y-is-stale.md`
bead: B87
**Lane:** logic · **Depends on:** B68

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the spawn slot table's `y` is REGENERATED with the map's profile, so a placement's `y` equals its slot's `y` for every map, every mode and every player count |  |  |
| 2 | a mobile's anchor is ON the ground: the cell it stands in, or the cell its feet rest on, is solid terrain — measured with `isSolid`, not with the function that produced the value |  |  |
| 3 | `MOBILE_GROUND_OFFSET` is either used by the renderer to place the sprite's feet on the surface, or it is removed and the placement's `y` IS the surface row |  |  |
| 4 | the conformance matrix's §9 row 7 reports ZERO violations for all eleven maps |  |  |
| 5 | the test that checks the spawns checks them against the TERRAIN, not against the function that generated them — a value compared with its own generator is not a check |  |  |
| 6 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
