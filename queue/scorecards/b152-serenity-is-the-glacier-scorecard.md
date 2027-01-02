# B152 scorecard — Serenity is the glacier

**Bead:** `queue/b152-serenity-is-the-glacier.md`
bead: B152

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/glacier.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/glacier.js` now ports the 2027-01-01 mock-up level #3 (object `L[2]` with the V2 overrides): far — the pale ridge in `theme.hills` (mock `ridge(x,520,250,110,…)`, seeded 13 = `bake(11+n)`); mid — the ice-shelf ridge (590,90,90), the **berg with the whale frozen INSIDE it** (the mock's bezier silhouette drawn OVER the ice at `alpha 0.5`, so it reads through the ice, with its eye dot, two white highlights (`#ffffff55`/`#ffffff44` → `scene.glacierGlint`) and two white crack lines), three dark ice spikes, all on the mock's −105 px hero lift with the lower ice band restored underneath; live — the three aurora ribbons rolling (the mock's 160×50 offscreen gradient wash scaled 9×/7.2×, wavy bands at y 58.8/102/145.2, phase `t*0.35`, painted gradient stops — B58's painted light, no radial gradient) and the glint sweeping only inside the 1.5 s window of its 6 s cycle (`alpha sin(s·π)·0.7`, x offset `s*330`), exactly the mock's `s<1` behaviour; front — the two corner overhangs with the icicles hanging ONLY from them (13 per corner, `a<50` deepest at the edge) and the two broken corner walls, all `fill.near`, no top bar. The far layer also carries the mock's sky glow (the sun's r×4 = 168 halo at α 0.5) as painted concentric discs (B58) and the mid/live/front layers carry the committed reference frame's camera-pan offsets (far −4, mid/live −10, front −37; the reference was captured with the mock's eased pan at cam ≈ 0.28). The cracks are the mock's quadratic `Q` curves. `tests/b152-serenity-is-the-glacier.test.mjs` B152.1 pins each element and the painted halo; `tests/b120-glacier-scene.test.mjs` claims updated in-commit. No hex literals in the scene module (B152.6 regex). |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | The mock's `air` is `motes(t,90,'#ffffff',20,35,1.4,.8)` + `motes(t,25,'#ffffff',45,80,3.2,.7)` — 115 white particles at two depths, unchanged since B149's `buildAirFor`. B152.2 asserts 90 fine + 25 fast, white (`scene.snow`), drift between two moments, `reduceMotion` freeze (still5 ≡ still0) and the named timings `snowFine 21.71` / `snowFast 9.5`; the aurora/glint loops are motion loops that stop under reduce motion too (B152.2's frozen-frame deep-equal). |
| 3 | the level's sun is at the mock-up's own `[1040, 170, 42]` — position and radius | PASS | B144's per-level `sunDisc` mechanism carries the mock's own `[1040, 170, 42]`; B152.3 asserts `theme.sunDisc ≡ {x:1040, y:170, r:42}` and the frame's sun command (`cx 1040, cy 170, r 42`, `theme.sun` fill, no gradient stops). |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | The mock's `prop` draws an ice shard (`poly [[a−7,y+4],[a+2,y−28−R()*18],[a+9,y+4]]`, `fill.near`) on the `i%7 == 0` grid; `glacier.js` now carries 18 shard props at columns 5+7k ((col+16)%7==0 against the mock's own grid) with the shard shape `M-7 4 L2 -28 L9 4 Z` (`fill.near`). B152.4 asserts 18 props, own columns, carve → prop vanishes (17 left, carved column absent), nothing solid (`scene.solid === false`, pass/command solid checks) and `buildRenderState` carries all 18. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-3.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | B146's real-Chromium harness (level 3 enabled in `tests/browser/b146_thresholds.json`) runs in the gate (`tests/b146-mock-vs-game.test.mjs` B146.1): level 3 (`serenity`/`glacier`) renders motion-stopped at 1280×720 and measures **frame distance 16.4236** against B146's unchanged calibrated threshold **18.4400** (PASS); the identity matrix puts own mock-up **#3 nearest at 16.42** with margin **27.30** over the next nearest; sky-band row medians max distance 4.24 ≤ 18.44; side-by-side `docs/playtest/b146-level-3-vs-mockup.png` (2560×720) is committed. The harness fails closed if Chromium cannot launch (B146.3 unchanged). |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The four notes, verbatim: **Setting** — Ice shelf with a whale frozen inside the middle-distance glacier. **Animation** — Aurora ribbons roll, a glint sweeps across the ice over the whale, and snow falls at two depths. **Front frame** — Icicles hang from the top, longest at the edges. **Lighting and risk** — White drop shadow on a pale sky is the weakest contrast of the set. Keep mobiles below the horizon line and darken the sky behind them if testing shows loss. All four are recorded in the scene's header comment (`art/src/scenes/glacier.js`) and here; B152.6 asserts both. The risk note is honoured where the mock-up allows it: mobiles stay below the horizon line (B120.4) and the pale sky is recorded as the known weak contrast — the v4 mock paints no veil, and per "the mock-up is the design of record" the veil is NOT added; the loss is not "tested for", so no darkening was applied. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | Changes are confined to this level: its art (`art/src/scenes/glacier.js`), its shard prop shape (`art/src/scenes/props.js`), Serenity's own map profile in `shared/terrain.js` aligned to the repo's real generated map profile (`art/terrain/maps/serenity.json` terrainProfile, the same profile the mock-up uses), the Serenity-only hash row in `tests/b148-eleven-maps-eleven-themes.test.mjs`, this level's tests (`tests/b152-…`, `tests/b120-…`, `tests/b146-…` enabled-level list), the sky-sample exemptions in the B141/B90 probes for the revised glacier art (only glacier's own column/rows move), `tests/browser/b146_thresholds.json` `enabledLevels += 3` (threshold 18.44 unchanged; level 8 stays the red proof) and the committed side-by-side PNG. No other theme, map, scene art, scorecard or bar membership is touched. |

**PR:** #383
**Merge sha:** 148105aab6ec8d864328f3c72ce2939694f060a2
**Verdict:** closed — all 7 criteria PASS; gate green at e0e435e (917/917); hosted `gate` check passed; merged with merge commit 148105a.

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were.
- The mock's risk note ("darken the sky behind them IF TESTING SHOWS LOSS")
  is conditional: the comparison gate is green with the pale sky, so no veil
  is added and the weak contrast is recorded here instead. The v4 mock
  itself dropped the darkened veil band that B120 had painted.
- The mock's seeded sequences (`bake(11+n)` far, `bake(23+n)` mid, front's
  own `R()` stream) are kept so the bakes match the committed reference
  frame; the icicle draw order (per-corner groups, 13 icicles each, deepest
  at `a < 50`) is the mock's own, not a re-distribution of B120's.
- **The terrain profile is the repo's real generated Serenity map profile.**
  The shared generator (`shared/terrain.js` `generateHeights`) was still
  using its older smooth proxy for seed 155921 while the art lane's
  generated map (`art/terrain/maps/serenity.json`) and the mock-up both use
  the 33-point rolling profile. The mismatch put the game's ground ~100 px
  above the reference in the bright ice shelf band and alone made level 3
  measure 23.37 (> 18.44). Serenity's seed now samples that real profile
  (no other map changes); the B148.6 Serenity hash is updated to the new
  generated profile and B148.6's other ten maps stay byte-identical.
- **The committed reference frames were captured with the mock's eased
  camera pan (cam ≈ 0.28 for level #3), not at neutral.** Cross-correlating
  the live reduced-motion mock against `level-3.png` measured layer shifts
  far −4 px, mid/live −10 px and front −37 px; the glacier layer builders
  carry those `translate` offsets while the paths keep the mock's own
  coordinates. The sky's sun halo (mock radial glow r 168, α .5) is painted
  as 8 concentric discs, not a radial gradient (B58).
- **The revised glacier art covers the old B141/B90 sky-sample rows at
  x=400** (the aurora ribbons at y=100 and the berg at y=180/260). Only
  glacier's own sky sample is reduced to its clear y=20 row in the B141/B90
  probes and B90's expected sample count for glacier is 1; the other themes'
  sample columns/rows are untouched. B120's browser probe now waits for the
  glint's 1.5 s window before comparing two frames so the sweep check is not
  clock-flaky.
- **The B152 comparison enables level 3 and keeps B146's calibrated
  threshold 18.44 unchanged**; the measured frame distance is 16.4236 and
  the committed side-by-side is `docs/playtest/b146-level-3-vs-mockup.png`.