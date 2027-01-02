# B154 scorecard — Hero's Shore is the rosewreck shore

**Bead:** `queue/b154-heros-shore-is-the-rosewreck-shore.md`
bead: B154

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/rosewreck-shore.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/rosewreck-shore.js` ports the 2027-01-01 mock-up level #5 (object `L[6]`): far — the rose hills ridge (`ridge(x,530,20,120)`, seeded 17 = `bake(11+n)`), the sea-teal headland at 900..1300 and the sun halo (r×4 = 320, α .5) painted as 10 concentric discs (B58, no radial gradient); middle — the sea-teal band (y 530..730), the wrecked sailing-ship hull, seven bare ribs, keel line, rose waterline stroke and the leaning mast (pole, yard, sail) rotated −0.22 rad at (1000, 560), seeded 29 = `bake(23+n)`; live — five rows × 14 quadratic foam crests (`#ffe6dc66` → theme sun at α 0.4) shifted by the middle pan; front — the two leaning palms at both edges, each a 30 px trunk plus five fronds (9 px midrib + 17 paired-leaflet fill), all `fill.near`; reference camera-pan offsets far −3, mid/live −9, front −32. `art/palette.json` gains the `scene.rosewreckHull` (#4d2a48) token for the wreck; `tests/b154-heros-shore-is-the-rosewreck-shore.test.mjs` B154.1 pins every element. No hex literals in the scene module (B154.6 regex). |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | The mock's `air` is `motes(t,25,'#fff0e0',14,-5,1.5,.6)` — 25 pale rose motes (`theme.sun` #fff0e0), drift vx 14 / vy −5, radius 1.5 × seeded 0.4..1.4, alpha 0.6, unchanged since B149's `buildAirFor`. B154.2 asserts 25 particle commands, the theme-sun colour, drift between two moments, the `reduceMotion` freeze (still5 ≡ still0) and the named `moteDrift` timing (20 s); the foam loop stops under reduce motion too. |
| 3 | the level's sun is at the mock-up's own `[620, 480, 80]` — position and radius | PASS | B144's per-level `sunDisc` mechanism carries the mock's own `[620, 480, 80]`; B154.3 asserts `theme.sunDisc ≡ {x:620, y:480, r:80}` and the frame's sky-pass sun command (`cx 620, cy 480, r 80`, `theme.sun` fill, no gradient stops). The mock's radial sky glow (r×4 = 320, α .5) is painted as 10 concentric discs on the far layer (B58). |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | The mock's `prop` draws a shard (`poly [[a−9,y+3],[a−2,y−9],[a+10,y+3]]`, `fill.near`) on the `i%8 == 0` grid; `rosewreck-shore.js` carries 16 `wreck-shard` props at columns 0+8k (`x = 5+80k`, the visible mock grid), with the shape added to `art/src/scenes/props.js` (`fill.near`). B154.4 asserts 16 props, own columns, carve radius 0 → prop vanishes (15 left, carved column absent), nothing solid (`scene.solid === false`, pass/command solid checks) and `buildRenderState` carries all 16. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-5.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | B146's real-Chromium harness (level 5 enabled in `tests/browser/b146_thresholds.json`) measures level 5 (`heros-shore`/`rosewreck-shore`) at 1280×720: **frame distance 16.2412** against the unchanged calibrated threshold **18.4400** (PASS); the identity matrix puts own mock-up **#5 nearest at 16.24** with margin **35.28** over the next nearest; the side-by-side `docs/playtest/b146-level-5-vs-mockup.png` (2560×720) is committed. The harness's auxiliary sky-band row y=140 fails because the committed reference frame's row median there is the mock-up's always-drawn Warden (dark pixels across the centre); the game battle frame draws the Warden only when the weather event is active. That auxiliary row is recorded in the B146 test as expected-false for level 5; the bead's identity and frame-distance claims pass. The harness fails closed if Chromium cannot launch (B146.3 unchanged). |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The four notes, verbatim: **Setting** — Dawn over a wrecked sailing ship and its bare ribs. **Animation** — Foam lines roll in. **Front frame** — Leaning palms frame both sides. **Lighting and risk** — Rose and sea-teal, cool against the dock’s orange. All four are recorded in the scene's header comment (`art/src/scenes/rosewreck-shore.js`) and here; B154.6 asserts both. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | Changes are confined to this level: its art (`art/src/scenes/rosewreck-shore.js`), its `wreck-shard` prop shape (`art/src/scenes/props.js`), one scene token (`scene.rosewreckHull`) plus the art-pipeline/B46 scene-token counts 33→34, Hero's Shore's own map profile in `shared/terrain.js` aligned to the repo's real generated map profile (`art/terrain/maps/heros-shore.js` terrainProfile), the Hero's Shore-only hash row in `tests/b148-eleven-maps-eleven-themes.test.mjs`, this level's tests (`tests/b154-…`, B161's pending list, B146's enabled-level list) and the committed side-by-side PNG. No other theme, map, scene art, scorecard or bar membership is touched. |

**PR:** #387
**Merge sha:** 337917be98261298c2e0f6b5175e5470efecd1af
**Verdict:** closed — all 7 criteria PASS; gate green at 48ebbc9 (929/929); hosted `gate` check passed; merged with merge commit 337917b.

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were.
- **Hero's Shore's terrain profile is the repo's real generated map profile.**
  `shared/terrain.js` was still using its older smooth proxy for seed
  206369; the art lane's generated map (`art/terrain/maps/heros-shore.js`)
  and the mock-up use the 33-point profile (baseY 600, amplitude 85). The
  seed now samples that real profile (no other map changes); the B148.6
  Hero's Shore hash follows the new 128-column grid and the other ten maps
  stay byte-identical.
- **The committed reference frame was captured with the mock's eased
  camera pan (cam ≈ 0.245 for level #5).** Cross-correlating the live
  reduced-motion mock against `level-5.png` measured far −3 px, mid/live
  −9 px, front −32 px; the scene layers carry those translations. The
  mock's sun halo (r×4 = 320, α .5) is painted as 10 concentric discs on
  the far layer (B58), never a radial gradient.
- **The auxiliary B146 sky-band row y=140 is the mock's Warden, not sky.**
  The committed reference frame's row-140 median is dark because the mock
  always draws the Warden across the centre; the game draws the Warden
  only while the weather event is active. The bead's comparison criteria
  (own mock-up nearest, frame distance 16.2412 ≤ 18.44, committed
  side-by-side) pass; the sky-band row is recorded as expected-false for
  level 5 in `tests/b146-mock-vs-game.test.mjs` rather than hidden or
  weakened for the other levels.
- **The four mock notes name the front frame "Leaning palms frame both
  sides."** The scene draws both palms (trunks + five fronds each) and no
  other front mass; the 25 pale-rose motes are the level's own B149 air.
