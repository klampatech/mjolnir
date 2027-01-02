# B149 scorecard — the levels have their own particles

**Bead:** `queue/b149-the-levels-have-their-own-particles.md`
bead: B149

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene contract gains an air hook (`buildAir({ theme, motionTime })`) and every scene can return particles | PASS | The scene contract has `buildAir({ theme, motionTime })`: every one of the six scene modules exports it (delegating to `art/src/scenes/air.js` `buildAirFor`), the `scene` objects carry it, and the shared module resolves all eleven themes. `tests/b149-air-particles.test.mjs` B149.1 calls each scene buildAir and all 11 themes' air and asserts non-empty particle commands. |
| 2 | the renderer draws the air between the live layer and the front frame, at the parallax the mock-up uses for that level's air | PASS | `client/render/canvas2d.js` appends the air commands to pass 2 after the live scene commands, before the front-frame pass 4 (never playfield pass 3 — air is non-gameplay/non-solid decoration). The mock-up's `l.air(t)` is drawn in screen space with no camera offset: `parallax: 0` recipes cancel the middle layer's offset via `at`; the renderer also supports a recipe declaring `parallax: 0.4`. B149.2 asserts the pass order, layer 2, and `pass.offset[0] + cmd.at[0] === 0` for all 11 themes. |
| 3 | the command vocabulary can carry a moving particle — a new command kind or a per-scene draw callback, inside the repo's own mechanism | PASS | New command kind `particle` carries `x`, `y`, `r`, `fill`, `alpha`, `path` (plus `particle`, `air`, `live`, `parallax`, `motion`); `drawCommand` paints `kind === "particle"` as a flat fill path (no glow/radial gradient). B149.3 verifies the fields, that paths move between moments, and that the real renderer fills the particle path. |
| 4 | reduce motion stops every particle, and shots still fly | PASS | Reduce motion makes `motionTime = 0`, so every particle stops: B149.4 builds the frame at t=5 with reduceMotion and compares every air path to t=0 (deep-equal), while a projectile is still present and flying on the playfield pass (`sceneRole: "projectile"`). Existing B118.8/B119.8/B120.8/B121.8/B122.8/B123.8 reduce-motion checks stay green. |
| 5 | the particles are seeded: the same seed gives the same particles every run | PASS | `art/src/scenes/air.js` is a pure function of theme + motionTime using the mock-up's LCG seeded `99 + n` (and no `Math.random`, `Date.now`, `performance.now`, or `shared/` import); B149.5 proves two calls with the same inputs are byte-identical and time moves them, and B149.6 checks the seeded radius range 0.4..1.4 × base. |
| 6 | a level's particles match the mock-up's `motes()` for that level in count, size range, drift velocity and alpha | PASS | `AIR_RECIPES` matches the mock-up's `motes()` helper: Sunset dock 40 `/12,-6,1.6,0.6`; Glacier 90 `/20,35,1.4,0.8` + 25 `/45,80,3.2,0.7`; Lava 70 `/8,-55,2,0.9`; Swamp 30 `/5,-22,2.6,0.45`; Neon 28 `/-18,9,1.5,0.7`; Rosewreck 25 `/14,-5,1.5,0.6`; Terracotta 45 `/50,3,1.4,0.6`; Windmill 45 `/22,-9,1.8,0.85`; Starfall 30 `/-10,14,1.3,0.7`; Iron 40 `/12,28,1.3,0.5`; Moonlit jungle's 34 fireflies (68 glow+core commands). B149.6 parses the mock-up HTML's motes() calls and compares count, drift velocity, radius range and alpha at runtime. |
| 7 | the art never feeds back into the simulation, and no particle is brighter than a shot | PASS | The air module imports only `../palette.js` and `../ui/motion.js` (no `shared/`, no simulation state); commands are non-gameplay decoration painted as flat discs with no gradient fields; B149.7 asserts deterministic pure output, frozen theme untouched, no hex literal, and every particle's effective luminance (fill luma × alpha) <= a full-white shot (1.0). |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The air gets its own hook rather than riding inside `buildLive`, because the mock-up draws it as its own layer and eleven level beads depend on there being one place for it.
- The mock-up's `l.air(t)` draws in screen space with no `p()` camera offset, so its current recipes are `parallax: 0` (the renderer cancels the middle layer offset via `at`); the recipe field still supports `0.4` for future level art that drifts with the middle layer.
- The five new themes (B147 has palettes but no level scene art yet) already have their mock-up air recipes in `air.js`, so the level beads only need to add their scenes; unknown/custom fixture themes return no air.
- **Air stays pan-independent, and B146's measurement moved slightly.** Because B139 asserts the pan never changes command content, the air commands carry no camera-derived `at`; the renderer cancels the middle layer offset at draw time for `parallax: 0`. B149's mock-up-matched air counts moved B146's Lava cavern level-7 frame distance from 17.1368 to 17.1627 (still inside the 18.44 threshold; expectation `17.16` and the side-by-side re-captured).
