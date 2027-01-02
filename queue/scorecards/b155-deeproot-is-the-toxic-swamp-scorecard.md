# B155 scorecard — Deeproot is the toxic swamp

**Bead:** `queue/b155-deeproot-is-the-toxic-swamp.md`
bead: B155

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/toxic-swamp.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/toxic-swamp.js` ports the 2027-01-01 mock-up level #6 (the mock's own `#level-6` hash, object `L[4]` with the V2 Deeproot override): far — the moss ridge (`ridge(x,500,60,40)`, seeded 15 = `bake(11+n)`), the 16 drowned trunks and the painted sun halo (r×4 = 240, α .5) as 10 concentric discs (B58, no radial gradient); middle — the two lantern mangroves at 140/640 (trunks, seven root legs each, the two boughs `M150 200 Q320 130 470 175` and `M650 210 Q560 150 430 180`, seeded 27 = `bake(23+n)`), the stilted tank at 1040..1260 (body, roof, three legs, two moss bands), the outflow pipe body at 880..1050 and its two supports, and the 29 canopy dots; live — the acid stream pouring into the painted pool glow (8 discs), three lantern pods hanging from the boughs and bobbing/glowing (cords, pods, cores, 3×8 painted glow discs), and 27 fog glows drifting at three depths (540/590/640, 27×6 painted discs), all in the middle layer behind the terrain; front — the twisted roots and reeds down both sides (two side masses, four branch hooks, six root hooks, twenty reeds, seeded 41 = `bake(37+n)`), static. `art/palette.json` gains `scene.swampMoss` (#46602c) for the ridge/trunks/tank bands. Reference camera-pan offsets far −2, mid/live −4, front −15. `tests/b155-deeproot-is-the-toxic-swamp.test.mjs` B155.1 pins every element; B122.2–B122.6 updated to the revised art. No hex literals in the scene module. |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | The mock's `air` is `motes(t,30,'#d4ff3d',5,-22,2.6,.45)` — 30 acid-green motes (`theme.shadow` #d4ff3d), drift vx 5 / vy −22, radius 2.6 × seeded 0.4..1.4, alpha 0.45, unchanged from B149's `buildAirFor`. B155.2 asserts 30 particle commands, the theme-shadow colour, drift between two moments, the `reduceMotion` freeze (still5 ≡ still0) and the named `moteDrift` timing (20 s); the live lantern and fog loops stop under reduce motion too. |
| 3 | the level's sun is at the mock-up's own `[880, 230, 60]` — position and radius | PASS | B144's per-level `sunDisc` mechanism carries the mock's own `[880, 230, 60]`; B155.3 asserts `theme.sunDisc ≡ {x:880, y:230, r:60}` and the frame's sky-pass sun command (`cx 880, cy 230, r 60`, `theme.sun` fill, no gradient stops). The mock's radial sky glow (r×4 = 240, α .5) is painted as 10 concentric discs on the far layer (B58). |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | The mock's `prop` draws a bent quadratic reed (2.5 px, `fill.near`) on the `i%4 == 0` grid and a 6×14 seed head on every `i%8 == 0` column; `toxic-swamp.js` carries 32 props on columns 0+4k (`x = 5+40k`), alternating `swamp-reed` and `swamp-reed-head` shapes added to `art/src/scenes/props.js` (`fill.near`). B155.4 asserts 32 props, own columns, carve radius 0 → prop vanishes (31 left, carved column absent), nothing solid (`scene.solid === false`, pass/command solid checks) and `buildRenderState` carries all 32. B122.7 updated to the same counts. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-6.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | B146's real-Chromium harness (level 6 enabled in `tests/browser/b146_thresholds.json`) measures level 6 (`deeproot`/`toxic-swamp`) at 1280×720: **frame distance 12.1355** against the unchanged calibrated threshold **18.4400** (PASS); the identity matrix puts own mock-up **#6 nearest at 12.14** with margin **25.68** over the next nearest (#7 at 37.82); sky-band row medians max distance 0.00 ≤ 18.44; the side-by-side `docs/playtest/b146-level-6-vs-mockup.png` (2560×720) is committed. The harness fails closed if Chromium cannot launch (B146.3 unchanged). |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The four notes, verbatim: **Setting** — Drowned mangroves and a rusted outflow pipe. **Animation** — Lantern pods bob and glow, the pipe pours and fog drifts. **Front frame** — Twisted roots and reeds frame the sides and leave the top center open. **Lighting and risk** — Acid-green shadow. Keep fog behind the terrain so it never hides a mobile. Ironshaft could push the pipework further. All four are recorded in the scene's header comment (`art/src/scenes/toxic-swamp.js`) and here; B155.6 asserts both. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | Changes are confined to this level: its art (`art/src/scenes/toxic-swamp.js`), its two reed prop shapes (`art/src/scenes/props.js`), one scene token (`scene.swampMoss`) plus the art-pipeline/B46 scene-token counts 34→35, Deeproot's own map profile in `shared/terrain.js` aligned to the repo's real generated map profile (`art/terrain/maps/deeproot.js` terrainProfile, the same profile the mock-up's `PROF` uses), the Deeproot-only hash row in `tests/b148-eleven-maps-eleven-themes.test.mjs`, this level's tests (`tests/b155-…`, `tests/b122-…`, `tests/b146-…` enabled-level list), the toxic-swamp-only sky-sample top-row exemption in the B141/B90 probes (the revised mock's canopy fills y=20; x=400 stays the sample column and rows 100/180/260 are pure sky), the toxic-swamp-only particle list in B135, `tests/browser/b146_thresholds.json` `enabledLevels += 6` (threshold 18.44 unchanged; level 8 stays the red proof) and the committed side-by-side PNG. No other theme, map, scene art, scorecard or bar membership is touched. |

**PR:** #389 (merged 2027-01-02, merge commit `2ae0f5541bf2e376e982fb915edb9b82000c80e4`)
**Merge sha:** 2ae0f5541bf2e376e982fb915edb9b82000c80e4
**Verdict:** ACCEPT — gate green at head sha 8cf3335 (local gate: 935/935 pass, watchdog drift ok; hosted gate check passed on PR #389 before merge).

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were: the sky halo (r 240, α .5) is 10
  concentric discs on the far layer, the pool glow (r 80, α .6) is 8,
  each lantern glow (r 55, α .5) is 8 and each of the 27 fog glows (r 90,
  α .12) is 6. No radial gradient, shadow blur or filter anywhere.
- **Deeproot's terrain profile is the repo's real generated map profile.**
  `shared/terrain.js` was still using its older smooth proxy for seed
  231701; the art lane's generated map (`art/terrain/maps/deeproot.js`)
  and the mock-up use the 33-point profile (baseY 460, amplitude 95). The
  seed now samples that real profile (no other map changes); the B148.6
  Deeproot hash follows the new 128-column grid and the other ten maps
  stay byte-identical.
- **The committed reference frame was captured with the mock's eased
  camera pan (cam ≈ 0.12 for level #6).** Cross-correlating the live
  reduced-motion mock against `level-6.png` measured far −2 px, mid/live
  −4 px, front −15 px; the scene layers carry those fixed translations
  (paths keep the mock's own coordinates).
- **The revised mock's canopy band fills the top row (y=20).** The V2
  middle layer's every-60 canopy dots cover the whole top band, so the
  toxic-swamp sky probes treat y=20 as the level's own canopy art (like
  Moonlit jungle's canopy) and check the pure theme gradient at the clear
  x=400 rows 100/180/260; no other theme's sample moves.
- **The V2 Deeproot live layer replaces the V1 drips and bubbles.** The
  revised mock draws a static pour polygon + pool glow, three lantern pods
  hanging from the boughs (bob + glow), and 27 fog glows on one t*14 wrap
  1700 drift; B122 and B135 were updated to the revised live roles while
  the claims (lanterns bob and glow, the pipe pours, fog drifts behind the
  terrain, reduce motion freezes) stay tested.
