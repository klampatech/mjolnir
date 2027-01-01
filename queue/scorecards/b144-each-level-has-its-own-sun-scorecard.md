# B144 scorecard — each level has its own sun

**Bead:** `queue/b144-each-level-has-its-own-sun.md`
bead: B144

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | each level's sun is drawn at the **mockup's own position** — the same `x` and `y` per level, read from `docs/design/mockups/20-level-scenes-reference.js` (`sun: [x, y, r]`) | | |
| 2 | each level's sun is drawn at the **mockup's own radius** — 75 in Sunset dock, 70 in Moonlit jungle, 42 in Glacier, 90 in Lava cavern, 60 in Toxic swamp, 130 in Neon dusk | | |
| 3 | the sun is **where the mockup puts it**: Glacier's is near the top of the frame (`y = 170`), Lava cavern's near the bottom (`y = 610`) — not always on the horizon line | | |
| 4 | the proof is **behavioural and reads the mockup**: a test opens `docs/design/mockups/20-level-scenes/level-N.png` and compares the rendered sun against it. A test that greps the source for a coordinate is not a proof | | |
| 5 | **no glow** — the sun is a painted disc, not a radial gradient (`client/render/canvas2d.js`: "Light is painted, not glowed") | | |
| 6 | **B141's fix does not regress**: the sky still carries the theme's own gradient, the haze still clips at the horizon, and the six levels still read as six levels | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**
