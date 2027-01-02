# B153 scorecard — Skyline is the neon dusk

**Bead:** `queue/b153-skyline-is-the-neon-dusk.md`
bead: B153

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/neon-dusk.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | PASS | `art/src/scenes/neon-dusk.js` ports the 2027-01-01 mock-up level #4 (object `L[5]` with the V3 Skyline live wrapper): far — the 28 towers with 13 aerials (`rect(a,300+R()*200,54,H)` + aerials, seeded 16 = `bake(11+n)`) and the mock's sun halo (r×4 = 520, α .5) painted as concentric discs (B58, no radial gradient), plus the theme-hills horizon ridge for B90's hills scan; middle — 14 nearer rooftop blocks with 60×28 steps (seeded 28 = `bake(23+n)`), the monorail track, ring mast and 6 street posts; live — the rooftop billboard (two posts, 150×105 board, stuttering pink circle + cyan zigzag, α .3/.1 s stutter), the five skyline washes at x 500 and five horizontal washes at x 505, 110 seeded windows (dimmed 55% per the risk note), the four-car monorail (t*190 wrap 2600), the painted billboard glow (8 discs), and the falling star; the v1 floating ring arc is gone; front — four sagging cables and the right mast/street lamp (pole/arm/head/base), no left fire-escape mass (the v3 mock code and committed reference draw none); camera-pan offsets far −4, mid/live −11, front −40. `tests/b153-skyline-is-the-neon-dusk.test.mjs` B153.1 pins each element; `tests/b123-neon-dusk-scene.test.mjs` updated to the revised claims. No hex literals in the scene module (B153.6). |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | PASS | The mock's `air` is `motes(t,28,'#ff9ad5',-18,9,1.5,.7)` — 28 pink (`theme.sun` #ff9ad5) motes, drift vx −18 / vy 9, radius 1.5 × seeded 0.4..1.4, alpha 0.7, unchanged since B149's `buildAirFor`. B153.2 asserts 28 particle commands, the theme-sun colour, drift between two moments, the `reduceMotion` freeze (still5 ≡ still0) and `neonMotes 77.78`; the live loops stop under reduce motion too. |
| 3 | the level's sun is at the mock-up's own `[640, 470, 130]` — position and radius | PASS | PASS | B144's per-level `sunDisc` mechanism carries the mock's own `[640, 470, 130]`; B153.3 asserts `theme.sunDisc ≡ {x:640, y:470, r:130}` and the frame's sky-pass sun command (`cx 640, cy 470, r 130`, `theme.sun` fill, no gradient stops). The mock's radial sky glow (r×4 = 520, α .5) is painted as 10 concentric discs on the far layer (B58). |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | PASS | The mock's `prop` draws an aerial (`rect(a,y-22,3,25)` + `dot(a+1,y-22,3)`, `fill.near`) on the `i%6 == 0` grid; `neon-dusk.js` now carries 21 aerial props at columns 2+6k (`x = 25+60k`, the visible mock grid), with the `aerial` shape in `art/src/scenes/props.js` (`fill.near`). B153.4 asserts 21 props, own columns, carve radius 0 → prop vanishes (20 left, carved column absent), nothing solid (`scene.solid === false`, pass/command solid checks) and `buildRenderState` carries all 21. B123.7 updated to the same counts. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-4.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | PASS | B146's real-Chromium harness (level 4 enabled in `tests/browser/b146_thresholds.json`) runs in the gate (`tests/b146-mock-vs-game.test.mjs` B146.1): level 4 (`skyline`/`neon-dusk`) renders motion-stopped at 1280×720 and measures **frame distance 17.4582** against B146's unchanged calibrated threshold **18.4400** (PASS); the identity matrix puts own mock-up **#4 nearest at 17.46** with margin **16.42** over the next nearest; sky-band row medians max distance 12.88 ≤ 18.44; side-by-side `docs/playtest/b146-level-4-vs-mockup.png` (2560×720) is committed. The harness fails closed if Chromium cannot launch (B146.3 unchanged). |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | PASS | The four notes, verbatim: **Setting** — Rooftops against a striped retro sun. **Animation** — Windows switch on and off, a monorail crosses, a billboard sign stutters and a star falls. **Front frame** — Sagging cables, a fire-escape mast and a street lamp. **Lighting and risk** — Magenta shadow. Pink and cyan scenery competes with Sable, Vesper and Zephyr, so dim the windows if playtests confuse them. All four are recorded in the scene's header comment (`art/src/scenes/neon-dusk.js`) and here; B153.6 asserts both. The risk note is honoured by dimming the windows to 55% alpha (B123's existing rule). |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | PASS | Changes are confined to this level: its art (`art/src/scenes/neon-dusk.js`), its aerial prop shape (`art/src/scenes/props.js`), Skyline's own map profile in `shared/terrain.js` aligned to the repo's real generated map profile (`art/terrain/maps/skyline.js` terrainProfile, the same profile the mock-up uses), the Skyline-only hash row in `tests/b148-eleven-maps-eleven-themes.test.mjs`, this level's tests (`tests/b153-…`, `tests/b123-…`, `tests/b146-…` enabled-level list), the neon-dusk sky-sample column in the B141/B90 probes (x=1270 clear of the sun halo; the other themes unchanged), `tests/browser/b146_thresholds.json` `enabledLevels += 4` (threshold 18.44 unchanged; level 8 stays the red proof) and the committed side-by-side PNG. No other theme, map, scene art, scorecard or bar membership is touched. |

**PR:** #385
**Merge sha:** bdf6bbf75e88d428425a9ef17a52306796a16be0
**Verdict:** closed — all 7 criteria PASS; gate green at ea7cd0f (923/923); hosted `gate` check passed; merged with merge commit bdf6bbf.

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were.
- **Skyline's terrain profile is the repo's real generated map profile.**
  `shared/terrain.js` was still using its older smooth proxy for seed
  181081; the art lane's generated map (`art/terrain/maps/skyline.js`) and
  the mock-up use the 33-point profile (baseY 580, amplitude 45). Skyline's
  seed now samples that real profile (no other map changes); the B148.6
  Skyline hash is updated for the new 128-column grid and the other ten
  maps stay byte-identical.
- **The committed reference frame was captured with the mock's eased
  camera pan (cam ≈ 0.31 for level #4).** Cross-correlating the live
  reduced-motion mock against `level-4.png` measured far −4 px, mid/live
  −11 px, front −40 px; the neon layer builders carry those translations
  (paths keep the mock's own coordinates). The mock's sun halo (r×4 = 520,
  α .5) is painted as 10 concentric discs on the far layer, never a radial
  gradient (B58).
- **The revised mock code and committed reference draw no left
  fire-escape mass.** B123's v1 port carried a left mass + five landings
  from the first recipe; the fourth-version `L[5].front(x)` is the four
  sagging cables plus the right mast/street lamp (the design note's
  "fire-escape mast" names that mast), and `level-4.png` has no dark mass
  on the left edge. The scene drops the left mass; B123.2/B123.6 updated.
- **The sun halo covers the old B141/B90 sky-sample line at x=400 for
  neon-dusk.** Only neon-dusk's sample column moves to x=1270 (clear of
  the halo and the front cables) in the B141/B90 probes; the other themes'
  columns/rows are untouched. B144's covered-sun list already includes
  neon-dusk (the sun sits behind the rooftops at y 470).
- **The B153 comparison enables level 4 and keeps B146's calibrated
  threshold 18.44 unchanged**; the measured frame distance is 17.4582 and
  the committed side-by-side is `docs/playtest/b146-level-4-vs-mockup.png`.
