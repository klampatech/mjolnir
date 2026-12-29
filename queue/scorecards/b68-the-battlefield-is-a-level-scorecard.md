# B68 scorecard — the battlefield is a level

**Bead:** `queue/b68-the-battlefield-is-a-level.md`
bead: B68
**Lane:** logic · **Depends on:** B42, B46

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the terrain for a map is generated from that map's seed and is **not a flat line**: the surface height varies across the columns |  |  |
| 2 | the generation is deterministic: the same map and seed always produce byte-identical heights |  |  |
| 3 | every one of the eleven maps produces a DISTINCT profile — no two maps share a height array |  |  |
| 4 | the map's height profile is generated in `shared/terrain.js` and is available to the renderer, so the picture and the simulation agree |  |  |
| 5 | the spawn placements sit ON the generated surface (a mobile is never floating and never buried) |  |  |
| 6 | a blast on the generated terrain carves a crater that changes the surface, and the terrain below the crater is removed so a mobile can fall into it |  |  |
| 7 | the terrain generator is covered by a test that asserts, for every map, that the profile is non-flat, deterministic and distinct |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
