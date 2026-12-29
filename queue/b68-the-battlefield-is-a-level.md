# B68 — the battlefield is a level

**Lane:** logic · **Tier:** 2 · **Depends on:** B42, B46
**Scorecard:** `queue/scorecards/b68-the-battlefield-is-a-level-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

Every map is a flat line.

`shared/terrain.js` `createTerrain()` takes an optional `heights` array and,
when it is absent, fills **one `surfaceRow` across all 128 columns**. Nothing
else ever supplies a `heights` array: the server calls `createTerrain()` with
no options, and the map's own `seed` (`MAP_SOURCES` — Hollow 104729, Harbour
Town 130363, Serenity 155921, Skyline 181081, Hero's Shore 206369, Deeproot
231701, Wyrmspire 257053, Warmtower, Practice Slope, Starfall, Ironshaft) is
**never used to generate anything**. The eleven maps are eleven names.

Measured in a live match on 2026-12-29: the server's own `battle:damage`
terrain frame carried `heights: [40, 40, 40, ... ]` — flat at row 40 for all
128 columns, with a single bump where the crater had been carved.

In the original the battlefield IS the level: the arc threads a gap, a mobile
perches on a cliff, a blast takes out the ground under an opponent and it
falls. On a flat slab none of that exists, and the whole game reads as
"broken" even when every number is right.

## What must be true

1. the terrain for a map is generated from that map's seed and is **not a flat line**: the surface height varies across the columns
2. the generation is deterministic: the same map and seed always produce byte-identical heights
3. every one of the eleven maps produces a DISTINCT profile — no two maps share a height array
4. the map's height profile is generated in `shared/terrain.js` and is available to the renderer, so the picture and the simulation agree
5. the spawn placements sit ON the generated surface (a mobile is never floating and never buried)
6. a blast on the generated terrain carves a crater that changes the surface, and the terrain below the crater is removed so a mobile can fall into it
7. the terrain generator is covered by a test that asserts, for every map, that the profile is non-flat, deterministic and distinct
8. the gate is green

## Out of scope

the map's ART — how the landscape is drawn is a separate bead.
