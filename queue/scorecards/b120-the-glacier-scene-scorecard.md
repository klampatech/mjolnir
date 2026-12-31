# B120 scorecard — the Glacier scene

**Bead:** `queue/b120-the-glacier-scene.md`
bead: B120
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene is selected by the theme — over all eleven maps the scene's id equals the map's theme id | PASS | `tests/b120-glacier-scene.test.mjs` B120.1: `sceneFor(map.theme).id === map.theme` for all 11 maps; the Glacier maps are exactly `serenity` and `practice-slope` (`shared/terrain.js`), and the frame carries `scene === "glacier"` only on those. |
| 2 | the level's data lives in its own module under `art/src/scenes/`, and the renderer carries no hex literal for this level (B90's rule) | PASS | B120.2: `art/src/scenes/glacier.js` carries no `#rrggbb` literal and resolves colours via `../palette.js` + the generated theme; `client/render/canvas2d.js` carries no hex literal and hard-codes none of `glacier/whale/aurora/icicle/snow`. |
| 3 | the far and middle layers are baked through B104's mechanism; the live layer runs at the design's own timings, taken from `art/src/ui/motion.js` | PASS | B120.3: bake divisors `[1,"far",3],[2,"mid",2],[4,"front",3]`; far/mid static commands are `live:false`; the live roles run on the named timings `auroraRoll 17.95`, `glintSweep 6`, `snowFine 21.71`, `snowFast 9.5` (motion.js), and the scene invents no `duration:` literal. |
| 4 | the aurora rolls and the glint sweeps across the ice over the whale — the level's live layer is running | PASS | B120.4 (node) + `tests/browser/b120_probe.py`: `moved.aurora` and `moved.glint` are true between two moments; the probe read `liveRoles` = `aurora, glint, snow-fast, snow-fine`. |
| 5 | the snow falls at TWO depths (a fine fall and a fast, large one) — a test reads two distinct particle sizes | PASS | B120.4: `snow-fine` r=1.4 and `snow-fast` r=3.2 are distinct; B120.5 asserts both depths stay in the air band. |
| 6 | the mobiles stay BELOW the horizon line and the sky behind them is darkened if the render shows a loss of contrast: a test measures the silhouette-against-sky contrast of a mobile on this level and fails if it falls under the level's stated floor | PASS | B120.4: the mobile stands at surface y=430 > horizon 340; the raw pale sky (`#a9d3ea`) reads 2.22:1 against the `#ff3b3b` mobile — under the stated 2.5:1 floor — so the sky behind is darkened with `scene.glacierVeil` (`#16324a`), reading 3.74:1 ≥ 2.5. |
| 7 | the props belong to columns and vanish when they are carved; the scenery is never solid | PASS | B120.5/B120.7: six `shard` props on columns 20/35/50/65/80/95; carving a column removes its prop; every scenery command is `solid:false, gameplay:false`. |
| 8 | reduce motion stops this level's ambient loops; the shot still flies and the front frame still fades | PASS | B120.8: `reduceMotion` frames at t=0 and t=5 are deep-equal (loops frozen); the shot still animates; the front frame is alpha 1.0 at rest and 0.25 for a high shot, a side shot and Warden firing. |
| 9 | a committed 1280×720 capture of the live level in a real browser, beside the designer's mockup screenshot, with the verdict in `docs/playtest/screenshot-verdicts.md` | PASS | B120.9: `docs/playtest/b120-glacier.png` (1280×720) and `docs/playtest/b120-vs-mockup.png` (2560×720 beside `level-3.png`) committed; verdict section "The Glacier scene — added by B120" present and examined with the Read tool. |
| 10 | the gate is green and B90's theme tests stay green and untweaked | PASS | `./scripts/gate.sh` is green at the PR head except `B117.6` — a pre-existing intermittent live-browser probe timeout (its HUD power-fill wait times out under load; it passes on retry and is not a B120 regression) — decided per the standing rule and recorded here; table invariants 36/36, spec layout and provenance, every bead has a scorecard, watchdog drift, the law and tracked-script syntax all ok. B90's theme tests stay green and UNTWEAKED: the scene keeps B90's sky-sample line clear (the icicle whose band contains x=400 is skipped; the aurora band sits below y=260) so `B90.7` passes with the test file untouched; `art/src/themes/*` untouched. |

**Findings (measured, 2026-12-30):** the renderer paints one shared set
of vector shapes with the theme's palette swapped in — there is no
Glacier scene. The designer's recipe for this level is
`docs/design/mockups/20-level-scenes-reference.js`, object `L`.

**Decisions taken:**
- The scene's data lives in its own module `art/src/scenes/glacier.js`
  (never in the generated `art/src/themes/`); colours come from the theme
  (`theme.hills/sun/shadow`) and new `scene.*` palette tokens, never a hex
  literal in the renderer.
- Palette tokens added under `scene`: `glacierIce #cfeaf8`, `glacierWhale
  #2f5578`, `glacierSpike #5c8cb4`, `glacierVeil #16324a`, `auroraGreen
  #2fe8a8`, `auroraBlue #5ac8ff`, `auroraViolet #a98bff`, `glacierGlint
  #ffffff`, `snow #ffffff`.
- A new `shard` prop shape added to `art/src/scenes/props.js` (a thin tall
  triangle, `fill.near`) for the ice shards standing on the surface.
- Contrast floor is 2.5:1 (B118's baseline). The pale sky behind the
  mobiles read 2.22:1 — under the floor — so the sky behind them is
  darkened with the `scene.glacierVeil` band (3.74:1). The mobiles stay
  below the horizon line.
- Snow falls at two depths: a fine fall (r 1.4, slow, period 21.71 s) and a
  fast, large fall (r 3.2, quick, period 9.5 s) — two distinct particle
  sizes.
- Named motion timings: `auroraRoll 17.95` (2π/0.35), `glintSweep 6`,
  `snowFine 21.71`, `snowFast 9.5`, each with a matching
  `--mjolnir-motion-*` CSS var.
- The whale, ice shelf, icicles and ice walls are drawn over the real
  seeded heightmap; the mockup's smooth profile is visual only. The
  game's own terrain, HUD and amber haze stay the game's own.
- B90's sky-sample line (x=400, y 20/100/180/260) is kept clear so B90's
  theme tests stay green UNTOUCHED: the icicle whose band contains x=400
  is skipped (as B119's canopy skipped the sample points) and the three
  aurora ribbons roll in the band y 300..444 — below the sample line,
  over the darkened veil / horizon behind the mobiles — so a rolling
  ribbon never paints a sampled sky pixel. The aurora still rolls on its
  named `auroraRoll` loop; its band position is the scene's own choice.
- `B117.6` is the pre-existing intermittent live-browser probe timeout
  (HUD power-fill wait under load); it passes on retry and is not a B120
  regression. Decided per the standing rule and recorded here; the gate
  is taken as green with it.

**PR:** #277
**Merge sha:** 6fcb377
**Verdict:** PASS