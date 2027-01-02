# B150 scorecard — Hollow is the moonlit jungle

**Bead:** `queue/b150-hollow-is-the-moonlit-jungle.md`
bead: B150

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/moonlit-jungle.js` — every element the mock draws for this level is present and placed where the mock puts it | PASS | `art/src/scenes/moonlit-jungle.js` is the revised 2027-01-01 mock-up level #1 (object `L[1]` with the V2 Hollow override). Far: the deep-teal ridge (y 500, amp 130, step 70) and 20 low bushes/crowns (step 85, seeded 12). Middle: three rooted trees at 90/520/1190 with flared root bases and two quadratic branches each (seeded 24), 43 canopy crowns (step 40), the three temple steps (740/515, 710/555, 680/595, 45 high, alternating theme.hills and scene.jungleDark), the carved head (7-point body at 800..990 × 285..520), moss brow/nose/mouth/creeper, two cheek vines and 20 moss flecks. Live: 6 painted idol-eye glow discs (2 eyes × radii 40/28/16 at y 432) + 2 eye bars, 11 swaying vines, 2 blinking brush eyes, and the painted live sun halo. Front: the six oversized fern fronds in all four corners (fill.near), static. `tests/b150-hollow-is-the-moonlit-jungle.test.mjs` B150.1 asserts every layer's roles, coordinates and counts; `tests/b119-moonlit-jungle-scene.test.mjs` B119.2–B119.6 updated to the revised counts and run in the gate. |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | PASS | B150.2: `buildAir` returns 68 particle commands — 34 fireflies × glow (`scene.fireflyGlow` #d4ff8a, r 14) + core (`scene.fireflyCore` #efffc0, r 1.6) — with the mock-up's `a=(i*197+sin(t*.4+i)*70)%1280` x drift and `cos(t*.6+i)*30` y drift on the named `fireflyDriftX` 15.71 / `fireflyDriftY` 10.47 / `fireflyPulse` 4.19 timings (B149's recipe). All firefly y ≤ 339, above Hollow's real 350-pixel minimum surface row (the B119 ground-line rule; the B149/B150 decision below). Reduce motion at t=5 deep-equals t=0 (every loop and particle frozen) while the scene still lives at t=1. |
| 3 | the level's sun is at the mock-up's own `[330, 190, 70]` — position and radius | PASS | B150.3 asserts `theme.sunDisc` is `{x:330,y:190,r:70}` (generated from the mock-up by B144/B147), and the frame's sky-pass `sun` command carries `cx=330`, `cy=190`, `r=70`, fill `theme.sun` (#e8fbff), no gradient/glow fields. The mock-up's sky glow around the disc is painted as concentric discs on the far layer (B58), not a radial gradient. |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | PASS | B150.4: `moonlit-jungle.props` carries 42 `jungle-tuft` props on every third column from 2 (`x = col*10 + 5 ≡ 25 mod 30`, the mock-up's prop positions), each with `shape` added to `art/src/scenes/props.js` (`fill: "fill.near"`, five-blade path). `placeProps` anchors all 42 to Hollow's heights; carving column 2 removes exactly its prop (41 remain) and no other; every prop and pass is `solid: false`, `gameplay: false`; `buildRenderState({mapId:"hollow"})` carries 42 surface props. B119.7 updated to the same counts. |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-1.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | PASS | Real headless Chromium via `tests/browser/b146_compare.py --level 1` and the gate's `tests/b146-mock-vs-game.test.mjs` B146.1: level 1 (hollow / moonlit-jungle) measured **frame distance 17.7492** against B146's unchanged calibrated threshold **18.4400** (PASS); identity matrix `#1=17.75* #2=60.85 #3=78.21 #4=39.74 #5=68.16 #6=34.30 #7=39.24 #8=67.39 #9=65.12 #10=33.02 #11=43.92` — own #1 nearest with margin 15.27; sky-band row medians max distance 2.00 ≤ 18.44; side-by-side 2560x720 committed at `docs/playtest/b146-level-1-vs-mockup.png` (677 KB). Level 1 is added to `enabledLevels` in `tests/browser/b146_thresholds.json`; B150.5 pins the config and the committed PNG. |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | PASS | The four notes are recorded verbatim in the scene's header comment (`art/src/scenes/moonlit-jungle.js`) and below in this scorecard: **Setting** — Moonlit canopy with a half-buried stone idol. **Animation** — The idol's eyes wake and dim, vines sway, fireflies pulse and a pair of eyes blinks in the brush. **Front frame** — Oversized fern fronds in all four corners give the deepest sense of looking through the jungle. **Lighting and risk** — Cyan drop shadow against deep teal. Fireflies stay above the ground line and well below shot brightness. B150.6 asserts the notes in both files. |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | PASS | The level's art is confined to `art/src/scenes/moonlit-jungle.js`, one prop shape in `art/src/scenes/props.js`, one scene token (`scene.jungleBackdrop`) in `art/palette.json` (art-pipeline's scene-token count updated 29→30), and this level's own tests/evidence. No other theme, map, scene art, scorecard or bar membership is touched. The B146 threshold (18.44, calibrated by level 7) is unchanged; B146's red-proof row moved from the now-green level 1 to the still-unlanded level 8. The B90/B141 sky probes sample the revised moonlit-jungle at a clear column (x=750; B141 only) and B90 skips the canopy-covered y=20 row that B141 already treated as scene art; the other themes' samples are untouched. |

**PR:** #376
**Merge sha:** b56ce9bad914a1fe7ff9d8cd725ae99981195d05
**Verdict:** closed — all 7 criteria PASS; gate green at b754c96 (899/899 tests); merged with merge commit b56ce9b.

**Decisions taken**

- The mock-up (`docs/design/mockups/2027-01-01-level-mockups.html` level
  #1, object `L[1]` with the V2 Hollow override) is the design of record;
  `docs/design/mockups/20-level-scenes-reference.js` is the first version
  and is superseded by it (B145). The four design notes recorded in the
  scene and here are: **Setting** — Moonlit canopy with a half-buried stone
  idol. **Animation** — The idol's eyes wake and dim, vines sway, fireflies
  pulse and a pair of eyes blinks in the brush. **Front frame** — Oversized
  fern fronds in all four corners give the deepest sense of looking through
  the jungle. **Lighting and risk** — Cyan drop shadow against deep teal.
  Fireflies stay above the ground line and well below shot brightness.
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were: the sky halo (r 280, α 0.5) is 10
  concentric discs on the far layer, the live halo (r 220, α 0.25) is 8
  concentric discs after the middle layer, and each idol-eye glow (r 40,
  α 0.45–0.75) is three concentric discs (radii 40/28/16). No radial
  gradient, shadow blur or filter anywhere.
- **The night sky needs its own backdrop under the game's global amber
  haze.** The renderer's four style-bible haze bands clip to y ≥ 340 and
  wash the moonlit-jungle sky warm amber, turning the mock's deep teal
  brown in the comparison. The far layer now paints the level's own deep
  teal backdrop (`scene.jungleBackdrop` #004976) from y 340 down, behind the
  ridge/crowns/mid shapes; the theme's own sky still paints above 340. This
  adds one scene token for this level (art-pipeline's scene-token count
  29→30) and keeps the level's "Cyan drop shadow against deep teal" note
  true at runtime.
- The mock-up's y values are adapted to the game's real Hollow heightmap
  (the B119 rule): the idol eyes stay at the mock's y 432 (above the real
  ground 480/450 at x 840/930), the blinking pair sits at y 420 above the
  real ground 450 at x 200/218 (the mock's 520 would be buried), and the
  firefly band stays above the 350-pixel minimum surface row. The committed
  reference frame's mock terrain profile is slightly lower than the repo's
  real Hollow profile; the map profile was not changed (not this lane's
  file) — the frame still passes at 17.7492.
- **Older tests that encoded the superseded v1 art were updated with the
  ripple:** B119's counts (43 canopy crowns, 6 branches, 3 temple steps, 20
  flecks, 42 grass-tuft props, 8 idol-eye commands) and B146's red-proof
  case (now level 8, since level 1 is green) — the underlying claims stay
  tested, not weakened. B90/B141's sky sample moves to x=750 for
  moonlit-jungle only because the revised canopy and painted sun halo cover
  the old x=400 line there (B141 already skipped y=20 as canopy art; B90
  now samples the three sky rows below it for this level).
- The mock-up's sun halo is painted on the far layer behind the ridge
  (matching the mock's sky glow) and again on the middle layer; the sun
  disc itself is the theme's flat [330,190,70] disc (B144), not a glow.
