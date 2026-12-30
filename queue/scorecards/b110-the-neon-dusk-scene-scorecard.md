# B110 scorecard — the Neon dusk scene

**Bead:** `queue/b110-the-neon-dusk-scene.md`
bead: B110
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene is selected by the theme — over all eleven maps the scene's id equals the map's theme id |  |  |
| 2 | the level's data lives in its own module under `art/src/scenes/`, and the renderer carries no hex literal for this level (B90's rule) |  |  |
| 3 | the far and middle layers are baked through B104's mechanism; the live layer runs at the design's own timings, taken from `art/src/ui/motion.js` |  |  |
| 4 | the windows switch on and off, the monorail crosses and the neon ring stutters — the level's live layer is running |  |  |
| 5 | the scenery does NOT compete with the player: a test counts the fully-saturated pixels in the scenery and in the players' accents on a full frame and fails if the scenery outnumbers the accents (the style bible's at-most-three-saturated-things rule, measured) |  |  |
| 6 | the top-centre is not blocked by the front frame, and the star's fall is visible against the sky |  |  |
| 7 | the props belong to columns and vanish when they are carved; the scenery is never solid |  |  |
| 8 | reduce motion stops this level's ambient loops; the shot still flies and the front frame still fades |  |  |
| 9 | a committed 1280×720 capture of the live level in a real browser, beside the designer's mockup screenshot, with the verdict in `docs/playtest/screenshot-verdicts.md` |  |  |
| 10 | the gate is green and B90's theme tests stay green and untweaked |  |  |

**Findings (measured, 2026-12-30):** the renderer paints one shared set
of vector shapes with the theme's palette swapped in — there is no
Neon dusk scene. The designer's recipe for this level is
`docs/design/mockups/20-level-scenes-reference.js`, object `L`.

**Decisions taken:** the scene's data lives in its own module under
`art/src/scenes/` (never in the generated `art/src/themes/`); the level's
colours come from the theme data or `art/palette.json`, never from a hex
literal in the renderer; the scene is drawn over the real seeded heightmap,
with the mockup's smoothing visual only.

**PR:** —
**Merge sha:** —
**Verdict:** —
