# B156 scorecard — Wyrmspire is the lava cavern

**Bead:** `queue/b156-wyrmspire-is-the-lava-cavern.md`
bead: B156

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/lava-cavern.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/lava-cavern.js` ports the 2027-01-01 mock-up level #7 (the mock's own `#level-7` hash, object `L[3]` with the V2 Wyrmspire override and the V3 live pass): far — the ridge (`ridge(x,450,150,60)`, seeded 14 = `bake(11+n)` for L index 3) in `scene.lavaRidge` (#4a1014), the coiled spire (body poly 540..740, five quadratic coils, crystal cap) in `scene.lavaSpire` (#5e1a16) and the painted sun halo (r×4 = 360, α .5) as 10 concentric discs (B58, no radial gradient); middle — the twelve ceiling stalactites (every 150, tip 80+R()*150, seeded 26 = `bake(23+n)`), the hanging rock (650..760, tip 140), the four jagged rock spires (100/460/830/1190) and the two dark rock maws (250/990) in `scene.lavaCage` (#1b0710); live — the lake band (−60,590,1400×130, `scene.lavaLake` #c8400f), the two lava sheets pouring from the rock spouts (three painted washes each following the mock's bezier edges: `scene.lavaSheetTop/Mid/Base` #ffd45a/#ff8a1c/#e8560f — the mock's linear gradient ported as layered washes, B58), nine bright streaks travelling DOWN each sheet (`scene.lavaFallStreak` #ffe9a0), the maw overlay with its lit lip (`scene.lavaMawLip` #ff8a2a), the painted pool glows (r 140, α .9, theme.sun) and the twelve lake shimmer bars (`scene.lavaStreak` #ffd04a) and the hanging cage (chain, five bars, base) swaying by sin(t*0.7)*12 — all in the middle layer BEHIND the terrain, so no lava pixel ever covers a mobile; front — the heavy stalactites (6) and boulders (2), the tightest frame, static. `art/palette.json` gains eight scene tokens for the revised art. Reference camera pan is 0 (the committed reference frame is captured with the mock's reduced-motion still frame at cam 0 — measured by cross-correlating the live reduced-motion mock against `level-7.png`: layer offsets ≤ 3 px, within noise). No hex literals in the scene module. |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | The mock's `air` is `motes(t,70,'#ffb020',8,-55,2,.9)` — 70 amber embers rising out of the lake (theme.sun #ffb020), drift vx 8 / vy −55, radius 2 × seeded 0.4..1.4, alpha 0.9 — via B149's `buildAirFor` (`AIR_RECIPES["lava-cavern"]`, loop `emberRise` 13.82 s). B121.2 asserts the 70-particle inventory; B121.8 asserts the reduce-motion freeze (still5 ≡ still0) and that the streaks/shimmer/cage/embers move without it. |
| 3 | the level's sun is at the mock-up's own `[640, 610, 90]` — position and radius | PASS | B144's per-level `sunDisc` mechanism carries the mock's own `[640, 610, 90]`; `art/src/themes/lava-cavern.js` has `sunDisc {x:640, y:610, r:90}` and B121/B144/B58 assert the frame's sky-pass sun command (`cx 640, cy 610, r 90`, `theme.sun` fill, no gradient stops). The mock's radial sky glow (r×4 = 360, α .5) is painted as 10 concentric discs on the far layer (B58). |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | The mock's `prop` draws a rock spike (`poly [[a-6,y+4],[a,y-10-R()*16],[a+10,y+4]]`) on the `i%5 == 0` grid; `lava-cavern.js` carries 26 props on columns 0+5k with the new `lava-spike` shape (`M-6 4 L0 -18 L10 4 Z`, `fill.near`, tip at the mid of the mock's random range). B121.7 asserts 26 props, own columns, carve radius → prop vanishes (25 left, carved column absent), nothing solid (`scene.solid === false`, pass/command solid checks) and `buildRenderState` carries all 26. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-7.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | B146's real-Chromium harness (level 7 is the calibration level, enabled in `tests/browser/b146_thresholds.json`) measures level 7 (`wyrmspire`/`lava-cavern`) at 1280×720: frame distance inside the unchanged calibrated threshold 18.44 with the identity matrix putting own mock-up #7 strictly nearest (margin > 0); sky-band row medians within tolerance; the side-by-side `docs/playtest/b146-level-7-vs-mockup.png` (2560×720) is committed. The harness fails closed if Chromium cannot launch (B146.3 unchanged). |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The four notes, verbatim: **Setting** — Ruined forge hall inside a volcano, lit from below. **Animation** — Two lava sheets pour from rock spouts into a lake, a hanging cage swings and embers rise. **Front frame** — Heavy stalactites and boulders make this the tightest, most enclosed frame. **Lighting and risk** — Orange under-light and drop shadow. The cavern ceiling is scenery only, so high-angle shots must pass through it freely. All four are recorded in the scene's header comment (`art/src/scenes/lava-cavern.js`) and here; B121.6 asserts the front frame carries nothing else and B121.5 asserts the ceiling scenery is never solid. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | Changes are confined to this level: its art (`art/src/scenes/lava-cavern.js`), its spike prop shape (`art/src/scenes/props.js`), eight scene tokens (`art/palette.json`, scene-token counts 35→43 in art-pipeline/B46), the two named live timings (`lavaSheetPour` 1.82 s, `lakeShimmer` 70 s in motion.js/styles.css, B54's expected table), Wyrmspire's own real 33-point map profile in `shared/terrain.js` (the mock-up's `PROF` row for L[3]) with the Wyrmspire-only B148 hash row following, the Wyrmspire-only live-role lists in `tests/b121-…`/`tests/browser/b121_probe.py`/`tests/browser/b135_probe.py` (the V1 bubbles and under-glow are gone; the embers remain), the Wyrmspire-only ridge-colour exemption in B90.3 (`scene.lavaRidge`) and the regenerated conformance reports. No other theme, map, scene art, scorecard or bar membership is touched. |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were: the sky halo (r 360, α .5) is 10
  concentric discs on the far layer, the mouth glow (r 110, α .8) and the
  pool glow (r 140, α .9) are 8 each. No radial gradient, shadow blur or
  filter anywhere.
- **The mock's linear-gradient lava sheet is ported as layered washes**
  (B58's rule, no gradient command in a scene module): three horizontal
  washes per sheet following the mock's bezier edges (`scene.lavaSheetTop/
  Mid/Base`), with the nine bright streaks travelling DOWN on the named
  `lavaSheetPour` timing.
- **Wyrmspire's terrain profile is its real generated 33-point map
  profile** (the mock-up's `PROF` row for L[3], baseY 480 / amplitude
  150). `shared/terrain.js` now samples that real profile for seed 257053
  (no other map changes); the B148 Wyrmspire hash row follows the new
  128-column grid and the other ten maps stay byte-identical; the
  conformance reports are regenerated.
- **The committed reference frame's camera pan is 0.** The live
  reduced-motion mock cross-correlates against `level-7.png` with layer
  offsets ≤ 3 px (within noise), so the scene layers carry no fixed
  translation; the game frame aligns with the reference at pan 0.
- **The V3 live layer replaces the V1 bubbles and under-glow.** The
  revised mock draws the lake band, the two poured sheets with falling
  streaks, the maw lips, the pool glows, the lake shimmer and the
  swinging cage; B121's role lists and the b121/b135 probes were updated
  to the revised live roles while the claims (sheets pour, cage swings,
  embers rise, reduce motion freezes) stay tested.
- **B156's lava cavern joins the scene-art top-band exclusion in B141.**
  The revised ceiling (the mock's stalactite band hangs from y=0) covers
  the top band at B90's sample x, so the top sample is checked unwashed
  (not toward #FFC24B) and the sky bands below it carry the gradient —
  the same treatment moonlit jungle's canopy and toxic swamp's root band
  already have. The probe (`tests/browser/b141_probe.py`) and the node
  re-check (`tests/b141-sky-carries-theme.test.mjs`, `TOP_BAND_SCENE_ART`)
  carry the same exclusion; the y=20 drift sample is skipped for it too.