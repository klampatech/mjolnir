# B157 scorecard — Warmtower is the terracotta noon

**Bead:** `queue/b157-warmtower-is-the-terracotta-noon.md`
bead: B157

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/terracotta-noon.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/terracotta-noon.js` ports the 2027-01-01 mock-up level #8 (the mock's own `#level-8` hash, object `L[7]` with the V3 revision and the V4 far override + detail pass): far — the painted sun halo (r 260, α .7) as 10 concentric discs (B58, no radial gradient), the painted sun disc at 960,210,105 (`scene.terracottaSun`), and the four layered mesas at x −160/150/700/1200 with their vertical gradient (`theme.hills` → `scene.terracottaMesaLight`) ported as horizontal washes and four ochre strata bands each (α 0x66); middle — the three domed adobe buildings (the tall middle one the beacon watchtower) with roof trims, domes, spires, edge highlights and nine arched windows, plus the sixteen-block adobe town row seeded 30 = bake(23+7) with its optional domes, roof trims and 54 windows; live — the beacon glow (painted discs, r 80, α .8+.2 sin(t*5)) and flame, the cargo balloon (envelope + three seams + basket) drifting on t*9 wrap 1500 and bobbing on t*0.5, the 28 high cloud-bar strokes (7 clouds × 4 bars, α 0x22/0x33), the 54 painted sun-ray wash slices (9 rays, length 900, rotating on t*0.03), the 10 bird strokes (5 birds, t*22 wrap 1700), the 54 fog-glow ellipse discs (9 fog glows on three depth speeds), the 14 beacon sparks, the 48 town-glow discs (12 glows on t*3) and the swinging beacon flag; front — the two slim adobe arch shoulders in the top corners (mirrored, three trim curves each) and the one hanging lamp (cord, shade, bulb) at the left, with the sides and bottom open. The reference camera pan is measured from the committed frame and applied per layer: far/rays +2, middle/live +6, front +23. No hex literals in the scene module. |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | The mock's `air` is `motes(t,45,'#fff0c8',50,3,1.4,.6)` — 45 warm cream motes over the town, vx 50 / vy 3, radius 1.4 × seeded 0.4..1.4, α .6 — via B149's `buildAirFor` (`AIR_RECIPES["terracotta-noon"]`, `color: "scene.terracottaMote"` = #fff0c8, loop `moteDrift` 20 s). B157.2 asserts the 45-particle inventory, colour, drift and depth, that the motes move without reduce motion, and that time 5 under reduce motion deep-equals time 0. |
| 3 | the level's sun is at the mock-up's own `[960, 190, 0]` — position and radius | PASS | B144's per-level `sunDisc` mechanism carries the mock's own `[960, 190, 0]`: `art/src/themes/terracotta-noon.js` has `sunDisc {x:960, y:190, r:0}` (build.mjs regenerated), and the frame's sky-pass sun command is `cx 960, cy 190, r 0`, theme.sun fill, no gradient stops. The visible banded sun the mock paints in its far layer is ported as the `far-sun` disc at 960,210,105 in `scene.terracottaSun` (B157.3). |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | The mock's `prop` draws an adobe lamp post on the `i%11 == 0` grid (a 6 px post 34 px tall with a 5 px hooked arm); `terracotta-noon.js` carries 12 props on columns 6+11k (matching mock i 22+11k against the mock grid), shape `terracotta-post` (`fill.near`). B157.4 asserts 12 props, own columns, carve radius 0 → carved column's post vanishes (11 left), nothing solid (`scene.solid === false`, pass/command solid checks) and `buildRenderState` carries all 12. B157.5 asserts Warmtower's heights are the real 33-point map profile (`art/terrain/maps/warmtower.json` / the mock's PROF row for L[7]); shared/terrain.js samples that profile for seed 282407 (only Warmtower's B148 hash row moves). |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-8.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | B146's real-Chromium harness (`tests/browser/b146_compare.py`, level 8 added to `enabledLevels` in `tests/browser/b146_thresholds.json`, threshold unchanged 18.44) measures level 8 at 1280×720 motion-stopped: own mock-up #8 nearest at **15.7000** with margin **37.07** over the next nearest (#2 at 52.77) — identity PASS — and frame distance **15.7020 ≤ 18.4400** — PASS; the side-by-side `docs/playtest/b146-level-8-vs-mockup.png` (2560×720) is committed. The harness's auxiliary sky-band row y=140 (game [85,151,155] vs reference [59,151,155], distance 26.00) is the committed reference frame's mid-animation balloon/cloud band — level 8's reference is a snapshot of the animated mock while the game under reduce motion is the t=0 still — recorded as expected-false in B146.1 (the same auxiliary-row treatment B154 recorded for level 5's Warden band); the criterion's identity and frame-distance claims pass. The harness fails closed if Chromium cannot launch (B146.3 unchanged). |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The mock-up's four design notes, verbatim. Current V3 text the mock displays: **Setting** — A domed beacon tower over a lamp-lit adobe town, before a banded sun and layered mesas. **Animation** — The beacon burns, a hot-air balloon drifts and high cloud bars move. **Front frame** — Slim adobe arch shoulders in the top corners with one hanging lamp. Sides and bottom stay open. **Lighting and risk** — Turquoise and terracotta with cream highlights. The bead brief's V2 wording is recorded too: **Setting** — A furnace-crowned watchtower over an adobe town. **Animation** — The beacon flickers and a cargo balloon drifts. **Front frame** — Awning scallops in the corners. **Lighting and risk** — Turquoise and terracotta, the only dry daylight scene. Both sets are recorded in the scene's header comment (`art/src/scenes/terracotta-noon.js`) and here; B157.7 asserts all eight strings in both places. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | Changes are confined to this level: its art (`art/src/scenes/terracotta-noon.js`), its lamp-post prop shape (`art/src/scenes/props.js`), fourteen scene tokens (`art/palette.json`, scene-token counts 43→57 in art-pipeline/B46), its air recipe colour (`art/src/scenes/air.js` terracotta-noon only), its own theme sunDisc `[960,190,0]` (`art/src/themes/build.mjs` + regenerated `art/src/themes/terracotta-noon.js`; other ten theme modules byte-identical), its named live timings in `art/src/ui/motion.js`/`client/styles.css`/B54's expected table, Warmtower's own real 33-point map profile in `shared/terrain.js` with the Warmtower-only B148 hash row following (other ten maps byte-identical), the Warmtower-only ridge-as-mesas fallback in B90.3, moving terracotta-noon from B161's PENDING_THEMES to SCENE_THEMES, adding level 8 to `tests/browser/b146_thresholds.json` `enabledLevels` and moving B146's red-proof case from level 8 to level 9, the new `tests/b157-…` tests, and the regenerated conformance report. No other theme, map, scene art, scorecard or bar membership is touched. |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were: the far sun halo (r 260, α .7) is 10
  concentric discs, the beacon glow (r 80) 8 discs, the town glows (r 16) 4
  discs each, and the scaled fog glows are painted ELLIPSE discs; no radial
  gradient, no shadow blur, no filter. The mock's linear gradients (the mesa
  gradient and the ray falloff) are ported as washes (horizontal mesa bands,
  six radial ray slices) — no gradient command in the scene module.
- **The mock's final running layers are V3+V4, not the V1 block.** B145 says
  port what ends up running: the V4 `L[7].far` override replaces the V3
  striped-sun far with `glow(960,210,260) + dot(960,210,105)` and the four
  mesas; the V4 `more(7, …)` detail pass wraps the V3 live layer with rays,
  birds, fog, sparks, glows and the flag. The seven high cloud-bar calls in
  V3 compute an animated `a` they never use, so the bars sit at the mock's
  own static positions — ported as they run.
- **The mock's sun value is `[960, 190, 0]`; the visible sun is painted in
  the far layer.** `art/src/themes/build.mjs` carries Terracotta's
  `sunDisc` as the mock's final `L.sun` `[960, 190, 0]` (B144's mechanism),
  and the visible banded disc at 960,210,105 is the far layer's own
  `far-sun` command (as the mock draws it). The theme module was regenerated;
  the other ten theme modules are byte-identical.
- **The committed reference frame's camera pan is cam ≈ −0.176.** Measured by
  cross-correlating the live reduced-motion mock against `level-8.png`:
  far/rays +2 px, middle/live +6 px, front +23 px; the scene layers carry
  those fixed translations (paths stay in the mock's coordinates).
- **Sky-band row y=140 stays an auxiliary FAIL with its reason recorded.**
  Level 8's committed reference frame is a snapshot of the animated mock
  (the balloon and Warden sit at a different animation moment than the game
  under reduce motion, which is the t=0 still), so the harness's auxiliary
  row-median check reads [85,151,155] vs [59,151,155] (26.00); the bead's
  criterion 5 — identity matrix nearest-own and frame distance inside the
  B146 threshold — passes (15.7020 ≤ 18.44, margin 37.07), and B146.1
  records the row as expected-false exactly as B154 did for level 5's
  Warden band. No threshold was loosened.
- **Warmtower's terrain is its real generated 33-point map profile** (the
  mock-up's `PROF` row for L[7], baseY 540 / amplitude 70). `shared/terrain.js`
  now samples that real profile for seed 282407 (no other map changes); the
  Warmtower-only B148 hash row follows and the conformance report is
  regenerated.
- **The mock's props map to game columns 6+11k.** The mock draws its lamp
  post at `i % 11 == 0` on its 160-sample grid (`a = −155 + i*10`); the game's
  128-column grid maps column `c` to mock `i = c + 16`, so the 12 visible
  posts land on columns 6,17,28,…,127 and align with the mock's anchor.
