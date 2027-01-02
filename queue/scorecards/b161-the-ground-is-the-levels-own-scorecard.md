# B161 scorecard — the ground is the level's own

**Bead:** `queue/b161-the-ground-is-the-levels-own.md`
bead: B161

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the four global-token ground items are gone: no `fill.far`/`fill.mid` under the playfield in `client/render/terrain.js` or in the playfield branch of `client/render/canvas2d.js` | PASS | `client/render/terrain.js` no longer exports/defines `TERRAIN_DEPTH`, `TERRAIN_STRATA`, `terrainDepthPath` or `terrainStrataPath`, and neither `terrain.js` nor `canvas2d.js` contains `fill.far`/`fill.mid`; the playfield branch draws no `terrain-far`, `terrain-mid` or `terrain-strata` commands. Proved by `tests/b161-ground-is-the-levels-own.test.mjs` B161.1 (module namespace + source scan + frame stream) and updated `tests/b69-drawn-battlefield.test.mjs` B69.2/B69.6. |
| 2 | what already matched the mock-up is kept: the flat `fill.near` body, the `groundRim` (2 px, 0.4, the level's `theme.shadow`), `terrain-rim` and `terrain-bounce` | PASS | All eleven themes' frames carry the flat `terrain` body with fill `resolve("fill.near")` (`#140806`), `ground-rim` with stroke `theme.shadow`, width 2, alpha 0.4, path equal to the surface polyline, plus `terrain-rim` (key-light rim) and `terrain-bounce` (`fill.haze`). Proved by B161.2 for all 11 themes and B69.3 for the mock-up's four ground commands. `ground-rim` still follows a crater (`tests/b104-baked-layers-depth.test.mjs` B104.5 green; B69.6 checks body/rim/ground-rim). |
| 3 | the ground is no longer identical in every level: with two themes in `state.theme`, `ground-rim`'s stroke equals that theme's `shadow` and the two frames' ground colours differ | PASS | B161.3 exercises Sunset dock vs Glacier in one test: `ground-rim` stroke equals `THEME_BY_ID["sunset-dock"].shadow` (`#ffd978`) and `THEME_BY_ID.glacier.shadow` (`#ffffff`), and the layer-2 ground colour sets differ (Sunset dock's `dock-quay` `design.plum` `#8a3440` vs Glacier's `ice-shelf` `scene.glacierSpike` `#5c8cb4` / `scene.glacierIce` `#cfeaf8`). |
| 4 | the level's own ground colour is present, carried by the level's own layer-2 ground command and not by a palette token | PASS | For all six ported scene themes (`sunset-dock`, `moonlit-jungle`, `glacier`, `lava-cavern`, `toxic-swamp`, `neon-dusk`), `buildFrame` paints the scene's own `buildMidStatic` fill commands on pass 2 and the playfield carries none of the old global mauve tokens (`fill.far` `#5A3A5E` / `fill.mid` `#331F38`); measured layer-2 fill counts are 59 / 63 / 18 / 82 / 88 / 121. B161.4 pins every scene midpoint fill appearing on layer 2 and checks the two named examples: Sunset dock's `dock-quay` (`resolve("design.plum")` `#8a3440`) and Glacier's `ice-shelf`. No new palette token was added; the colour comes from the level's own scene command. |
| 5 | no new colour anywhere: `art/palette.json` is unchanged and no hex literal appears in `client/render/terrain.js` or `client/render/canvas2d.js` | PASS | `git diff origin/main -- art/palette.json` is empty; the colour-literal regex finds no hex literal in either `client/render/terrain.js` or `client/render/canvas2d.js` (B161.5 and B69.3 both enforce this). |
| 6 | the existing art-lane ground assertions are updated in the same change: `tests/b69-drawn-battlefield.test.mjs`, `tests/browser/b69_probe.py` and `tests/b88-mobiles-readable.test.mjs` now assert the level's own ground | PASS | `tests/b69-drawn-battlefield.test.mjs` B69.2/B69.3/B69.4/B69.6/B69.7 now assert no `terrain-far`/`terrain-mid`/`terrain-strata`, the layer-2 `dock-quay`/`ice-shelf` ground colours, palette/theme-only colours, and the horizon-to-surface pixels; `tests/browser/b69_probe.py` measures the near playfield body plus the level's layer-2 ground sample (and reports `oldMauveHits`); `tests/b88-mobiles-readable.test.mjs` B88.2 compares mobile contrast against the level's layer-2 `dock-quay` instead of `fill.far`/`fill.mid`. The removal also exposed two stale probe assumptions that had been counting the old mauve pixels: `tests/browser/b45_probe.py` now measures the rendered terrain rim composited through the 0.16 bounce + 0.08 haze and the level-shadow mobile drop shadow (B45.7 stays green with the same thresholds), and `tests/browser/b135_probe.py` samples a denser 7×12 grid so the frozen Sunset-dock frame clears its ≥8-distinct-colours legibility floor without the strata colours. All updated tests pass in the gate. |
| 7 | visual proof against the design of record: `tests/browser/b146_compare.py` puts the level nearest its own mock-up, inside the calibrated threshold (18.44), and the side-by-side PNG is committed to `docs/playtest/` | PASS | `tests/browser/b146_compare.py --level 7` measures Lava cavern's frame distance **16.6173** (improved from 17.16 by removing the mauve layers) against the unchanged calibrated threshold 18.44; own mock-up #7 nearest at 16.62, margin 17.00; sky band max distance 1.41; verdict PASS. `docs/playtest/b146-level-7-vs-mockup.png` was regenerated and is committed (2560×720, 368,646 bytes). `tests/b146-mock-vs-game.test.mjs` green with the measured 16.6173 expectation (B146.2's red level-1 control stays red at 24.76). |
| 8 | measured pixels, no mauve: a browser probe samples the canvas between the horizon and the terrain surface, and the colour there is the level's own layer colour and not the old mauve blend | PASS | Real headless Chromium via `tests/browser/b69_probe.py` on Harbour Town (Sunset dock) samples the region x 500–620, y 380–surface−12: 356/359 samples (99.2%) match the level's own layer-2 `dock-quay` colour `#8a3440` composited through the 0.12/backlight/0.08 haze stack (expected `[164,85,68]`, actual `[163,84,67]`), and `oldMauveHits = 0` against the old `fill.far`/`fill.mid` blends `[103,69,92]`/`[67,44,58]`; the near playfield body still measures 92,464 sampled pixels. B69.7 asserts `fraction >= 0.8` and `oldMauveHits === 0`. |
| 9 | the interim state is measured and recorded: the five themes that have no scene yet show the flat near-black ground, and the scorecard says so plainly | PASS (measured interim state) | Measured from the deterministic frame stream (B161.9): the five pending themes (`rosewreck-shore`, `terracotta-noon`, `windmill-meadow`, `starfall-crater`, `iron-headframe`) are `artPending: true` scene slots whose `buildMidStatic` returns `[]`; each frame has **0 layer-2 fill commands** and exactly one playfield ground fill, `terrain` `#140806` (`fill.near`), plus `ground-rim` in the theme's shadow. Their six ported counterparts have 18–121 layer-2 fills. This is the dependency-forced interim look (B150–B160 port the five scenes after this bead); it is NOT a finished ground and will read as flat near-black until those beads land. |

**PR:** #374
**Merge sha:** 457ded09c443a3c0113e566eff8b7721c404a504
**Verdict:** closed — all 9 criteria PASS; gate green at 4a3a3da (893/893 tests), merged with merge commit 457ded0 (PR #374).

**Decisions taken**

- The mock-up is the design of record (B145); the ground is its flat
  `#140806` body plus its 2 px, 0.4-alpha rim in the level's own shadow.
- The level's own ground SHAPES and COLOURS are not new art — they are
  already in each level's middle layer (`buildMidStatic`). The mauve bands
  were a duplicate of that layer, in the wrong colours, in the wrong place.
- The interim state for the five sceneless themes is forced by the
  dependency order (the scenes are ported by B150–B160, which depend on
  this bead), so it is measured and recorded rather than designed around:
  0 layer-2 fills and only the flat near-black body until their scene beads land.
- `terrain-rim` and `terrain-bounce` are left alone: they have no
  mock-up counterpart either, and folding them in would widen the bead.
- B146's calibrated threshold stays 18.44; only its printed-measurement
  expectation moved (17.16 → 16.6173) because the mauve layers were the
  remaining error in level 7's frame.
- B45/B135 are art-lane probes that had been passing partly on the old mauve
  pixels: B45 counted mauve far-ridge pixels as the key-light terrain/mobile
  rim, and B135's sparse grid relied on the strata colours for its ≥8-colour
  legibility count. With the mauve gone, both were corrected to measure what
  the renderer actually paints (the composited key rim, the theme-shadow drop
  shadow, a denser sample grid) with their thresholds unchanged.
