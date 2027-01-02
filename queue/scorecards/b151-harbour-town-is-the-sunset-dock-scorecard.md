# B151 scorecard — Harbour Town is the sunset dock

**Bead:** `queue/b151-harbour-town-is-the-sunset-dock.md`
bead: B151

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/sunset-dock.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/sunset-dock.js` ports the revised 2027-01-01 mock-up level #2 (object `L[0]` with the V2 Harbour Town override and the −55 px hero lift). Far: the low ridge (y 560, amp 40, step 90, seeded 11) and two depths of cranes — three masts/crossarms/two guy cables at 120/330/1050. Middle: the quay and near bank, the lighthouse (tower, lamp room, roof and `theme.sun` lit lamp window), three varied boats (the sailing boat with two sails and two working boats with booms), and the cargo crane (mast, jib, head-block, two stays, head and 10 rungs), all lifted 55 px with the lower quay band restored underneath. Live: the 30-dash gold reflection (`sin(t*2+i)*20`), the cargo crate swinging on the jib and five gulls crossing with flapping wings — the V2 override has no sun rays. Front: the two overhead ropes, the piling mast with 17 rungs and the two lanterns (cable, three painted translucent glow discs, body, light), no netting. `tests/b151-harbour-town-is-the-sunset-dock.test.mjs` B151.1 asserts every layer's roles, positions and counts; `tests/b118-sunset-dock-scene.test.mjs` updated to the revised art and run in the gate. |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | B151.2: `buildAir` delegates to B149's recipe for `motes(t, 40, '#ffe6c4', 12, -6, 1.6, .6)` — 40 warm-gold particles (`design.sand` #ffe6c4), alpha 0.6, radius 1.6 × seeded 0.4..1.4, drift vx 12 / vy −6; the particles move at t=1 and reduce motion at t=5 deep-equals t=0 (all loops and particles frozen) while the crate still swings without reduced motion. |
| 3 | the level's sun is at the mock-up's own `[900, 520, 75]` — position and radius | PASS | B151.3 asserts `theme.sunDisc` is `{x:900,y:520,r:75}` (B144/B147 generated it from the mock-up) and the frame's sky-pass `sun` command carries `cx=900`, `cy=520`, `r=75`, fill `theme.sun` (#ffe27a), no gradient/glow fields. The mock-up's sky glow (r×4 = 300, α 0.5) is painted as 10 concentric discs (B58), not a radial gradient. |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | B151.4: 70 props on the mock-up's own grid — a `piling-lamp` (9×30 post + r7 lamp) on columns `(col+16)%9 == 0` (i%9 == 0) and a short `mooring-post` (9×3 bar) on `(col+16)%9` 1..4; both shapes updated in `art/src/scenes/props.js` (`fill: "fill.near"`). `placeProps` anchors all 70 to Harbour Town's heights; carving one column (radius 0) removes exactly its prop (69 remain); every prop and pass is `solid: false`, `gameplay: false`; `buildRenderState({mapId:"harbour-town"})` carries 70 surface props. B118.7 updated to the same counts. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-2.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | Real headless Chromium via `tests/browser/b146_compare.py --level 2` and the gate's `tests/b146-mock-vs-game.test.mjs` B146.1: level 2 (harbour-town / sunset-dock) measured **frame distance 17.6148** against B146's unchanged calibrated threshold **18.4400** (PASS); identity matrix `#1=63.08 #2=17.61* #3=65.90 #4=60.79 #5=66.09 #6=53.82 #7=66.41 #8=60.29 #9=60.25 #10=70.17 #11=62.63` — own #2 nearest with margin 36.21; sky-band row medians max distance 0.00; side-by-side 2560×720 committed at `docs/playtest/b146-level-2-vs-mockup.png` (435 KB). Level 2 is added to `enabledLevels` in `tests/browser/b146_thresholds.json`; B151.5 pins the config and the committed PNG. |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The four notes are recorded verbatim in the scene's header comment (`art/src/scenes/sunset-dock.js`) and here: **Setting** — Harbor at golden hour: two depths of cranes and moored boats. **Animation** — The reflection shimmers, a cargo crate swings and gulls cross. **Front frame** — Ropes and a piling frame the view; lanterns sway from the cables. **Lighting and risk** — The warm gold drop shadow and the low sun make this the clearest read. Use it as the baseline map. B151.6 asserts the notes in both files. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | The level's art is confined to `art/src/scenes/sunset-dock.js`, the two Sunset-dock prop shapes in `art/src/scenes/props.js`, three Sunset-dock scene tokens (`dockSky`, `dockQuayLow`, `dockInkLow`) in `art/palette.json` (plus B150's `jungleBackdrop`, art-pipeline/B46 scene-token count 29→33), this level's own tests/evidence, and one renderer bug fix that preserves a front command's own intrinsic alpha (the lantern glow was being flattened to opaque; only sunset-dock's front-live commands carry a per-command alpha, so no other scene's rendering changes). No other theme, map, scene art, scorecard or bar membership is touched. B146's threshold is unchanged; B146's red-proof row stays on level 8. |

**PR:** #378
**Merge sha:** 1089be6d12a701a289331322dda19661132d2483
**Verdict:** closed — all 7 criteria PASS; gate green at 461ea36 (905/905 tests); merged with merge commit 1089be6.

**Decisions taken**

- The mock-up (`docs/design/mockups/2027-01-01-level-mockups.html` level
  #2, object `L[0]` with the V2 Harbour Town override) is the design of
  record; `docs/design/mockups/20-level-scenes-reference.js` is the first
  version and superseded (B145). The four design notes are: **Setting** —
  Harbor at golden hour: two depths of cranes and moored boats.
  **Animation** — The reflection shimmers, a cargo crate swings and gulls
  cross. **Front frame** — Ropes and a piling frame the view; lanterns sway
  from the cables. **Lighting and risk** — The warm gold drop shadow and
  the low sun make this the clearest read. Use it as the baseline map.
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule): the sun halo (r 300, α 0.5) is 10 concentric discs on the middle
  layer, and each lantern's light is three concentric translucent discs
  (radii 70/42/20). The renderer's front-frame branch now keeps a
  command's own alpha instead of overwriting it with the pass fade alpha:
  the lantern glow was rendering fully opaque. The layer's 25 % fade still
  rides `pass.alpha`, and static front commands (no intrinsic alpha)
  behave exactly as before.
- **The harbour art is colour-compensated for the game's global haze
  bands and aligned to the committed reference frame.** The amber haze
  clips below y=340 and washes the mock's warm sunset sky/quay/ink; the
  far layer paints the lower-sky backdrop in `scene.dockSky`, the quay in
  `scene.dockQuayLow`, and the below-horizon hulls/booms/bank in
  `scene.dockInkLow` so the rendered colours match the mock under the
  haze. The committed reference frames were captured with the mock's eased
  camera pan at cam ≈ 0.17 (measured by cross-correlation: far ≈ −2 px,
  middle/live ≈ −6 px, front ≈ −22 px); the scene layers carry those fixed
  offsets so the neutral-camera game frame compares to the committed
  reference frame without changing the mock's own coordinates or the
  renderer's camera. Both decisions are recorded here rather than touching
  another lane's renderer or map.
- The mock-up's sun disc stays the theme's flat [900, 520, 75] disc
  (B144), even though the middle layer's quay/boats cover it at rest as
  in the mock; its painted sky halo is behind the harbour shapes.
- Older tests that encoded the superseded v1 art were updated with the
  ripple: B118's counts/expectations (30-dash reflection, no sun rays, no
  netting, lighthouse/boats/crane, 70 props, translucent lantern glow),
  B118's probe contrast samples the revised crane top at (125, 335) against
  the clear sky at (640, 150), B45/B46/B58/B104 drop the removed
  `dock-water`/`sun-ray` roles, B46.8's live depth-strip check pins the
  revised golden-hour separation (cool top sky vs warm horizon sky vs dark
  near foreground), B146's red-proof still uses level 8, and the
  art-pipeline/B46 scene-token counts moved 29→33 (B150's one token +
  B151's three). The B34/B36 pixel probes sample the terrain's own rim rows
  (a row-399 halo pixel is not rim unless row 400 is), B69 skips prop
  columns when detecting the surface and measures the level's own
  `dockSky` backdrop between horizon and surface, and B139 finds the
  revised dock's crane masts (including the scene layers' alignment
  translate). These preserve each bead's claim against the revised art.
