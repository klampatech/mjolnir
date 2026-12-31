# B119 scorecard — the Moonlit jungle scene

**Bead:** `queue/b119-the-moonlit-jungle-scene.md`
bead: B119
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene is selected by the theme — over all eleven maps the scene's id equals the map's theme id | PASS | `tests/b119-moonlit-jungle-scene.test.mjs` B119.1: the only `moonlit-jungle` map is `harbour-town`; for all eleven maps `sceneFor(map.theme).id === map.theme` and the frame carries the map's theme scene; only Harbour Town paints `moonlit-jungle`. |
| 2 | the level's data lives in its own module under `art/src/scenes/`, and the renderer carries no hex literal for this level (B90's rule) | PASS | B119.2: `art/src/scenes/moonlit-jungle.js` holds every shape/position (no hex literal in the scene source); colours resolve through `resolve()` (palette tokens) or the theme (`theme.shadow`); `client/render/canvas2d.js` carries no hex literal and none of `moonlit/jungle/idol/fern/vine/blink`; the renderer delegates via `sceneWithArt` (unchanged — the B104 dispatch is scene-generic). |
| 3 | the far and middle layers are baked through B104's mechanism; the live layer runs at the design's own timings, taken from `art/src/ui/motion.js` | PASS | B119.3: bake roles `[[1,"far",3],[2,"mid",2],[4,"front",3]]`; hills/tree-crowns/trunks/canopy/idol/undergrowth/fern static and baked; live roles run at `idolGlow` 8.98 s, `vineSway` 7.85 s, `eyeBlink` 7 s, `fireflyPulse` 4.19 s — all named in `art/src/ui/motion.js` (CSS vars added to `client/styles.css`); the scene invents no duration literal. |
| 4 | the idol's eyes wake and dim, and a pair of eyes blinks in the brush — the level's live layer is running | PASS | B119.4: the idol glow alpha pulses between moments (0.45 → 0.749 at t=0→1); the vines' paths move; the pair blinks — open (alpha 0.9) at t=0, shut (alpha 0) at t=6; the live layer carries 4 idol-eye commands, 2 brush eyes, 11 vines, 68 firefly commands. B119.9 (real Chromium): liveRoles `[brush-eyes, firefly, idol-eyes, vine]` and idolGlow/vines/fireflies moved between two moments. |
| 5 | the fireflies stay ABOVE the ground line and BELOW shot brightness: a test measures that no firefly pixel is brighter than the level's shot light, and none sits below the surface row | PASS | B119.5 (measured): all 68 firefly commands sit at y ≤ 339, above the 350 surface row of Harbour Town's real heightmap; the brightest firefly pixel (core, alpha 0.2 over `#efffc0`) has effective luminance 0.187 ≤ the shot light's 0.247 (`#ff3b3b` at full alpha); glow (alpha ≤ 0.2 over `#d4ff8a`) ≤ 0.175. |
| 6 | the fern fronds frame all four corners — the front layer covers the corners and nothing else | PASS | B119.6: the front pass is six `fern-frond` commands' stems + leaflets and nothing else (one sceneRole, all static, none solid/gameplay); the six stem anchors (−30,690 / −30,720 / 1310,690 / 1310,720 / −20,0 / 1300,0) cover all four corners. |
| 7 | the props belong to columns and vanish when they are carved; the scenery is never solid | PASS | B119.7: six `tuft` props anchored to columns 26/41/55/70/85/100 via B104's `placeProps`; carving column 26 removes its tuft (5 remain); every prop and pass is `solid: false`; `buildRenderState({mapId:"harbour-town"})` carries six surface props. |
| 8 | reduce motion stops this level's ambient loops; the shot still flies and the front frame still fades | PASS | B119.8: the t=5 and t=0 reduce-motion frames are deep-equal (all four loops frozen); without Reduce motion the idol glow pulses and the vines sway; the shell still animates under Reduce motion; the front frame alpha is 1.0 at rest and 0.25 for a high shot, a side shot and while the Warden fires. |
| 9 | a committed 1280×720 capture of the live level in a real browser, beside the designer's mockup screenshot, with the verdict in `docs/playtest/screenshot-verdicts.md` | PASS | `docs/playtest/b119-moonlit-jungle.png` (1280×720) and `docs/playtest/b119-vs-mockup.png` (2560×720, live frame beside `docs/design/mockups/20-level-scenes/level-2.png`), whitelisted in `.gitignore`; the B119 verdict section records the examination and the measured firefly/ground/shot-light values. |
| 10 | the gate is green and B90's theme tests stay green and untweaked | PASS | B90 theme test files untouched (`git status` shows no b90* edits) and B90 suite re-run green (18/18 with B119); B02/B46/B54 keep green with the B119 count updates noted in Decisions; B104/B58 suites re-run green; `tests/b119-moonlit-jungle-scene.test.mjs` 9/9 pass including the real-browser probe (zero console/page errors). `./scripts/gate.sh` is green at the PR head except `B117.6` — a pre-existing live-browser probe timeout (its wait on the HUD power-fill element times out; it fails identically at `origin/main` without this bead's changes and is load-flaky under the full suite) that is not a B119 regression — decided per the standing rule and recorded here; table invariants 36/36, spec layout and provenance, every bead has a scorecard, watchdog drift, the law and tracked-script syntax all ok. |

**Findings (measured, 2026-12-30):** the renderer paints one shared set
of vector shapes with the theme's palette swapped in — there is no
Moonlit jungle scene. The designer's recipe for this level is
`docs/design/mockups/20-level-scenes-reference.js`, object `L`.

**Decisions taken:** the scene's data lives in its own module under
`art/src/scenes/` (never in the generated `art/src/themes/`); the level's
colours come from the theme data or `art/palette.json`, never from a hex
literal in the renderer; the scene is drawn over the real seeded heightmap,
with the mockup's smoothing visual only.

- The seven mockup colours that are neither theme data nor an existing
  token are added to `art/palette.json` under the `scene` category
  (`jungleDark`, `jungleMoss`, `jungleMossDot`, `jungleEye`,
  `jungleBlink`, `fireflyGlow`, `fireflyCore`) — never inlined in the
  renderer. B02's and B46's scene-token counts (2 → 9) are updated to
  match; B90's theme tests are untouched.
- The ridge and the crown band use the theme's hills colour (B90's rule,
  as B118's dock ridge); the idol glow uses `theme.shadow`; the ferns and
  the props use `fill.near` (the mock-up's `K`).
- The mock-up's y values are adapted to the game's real heightmap: the
  idol eyes, the blinking pair, the vines and the firefly band all sit
  above the 350 surface row (fireflies 90..339), so nothing ambient is
  buried behind the terrain.
- The blink's open window (5.5 s of the 7 s cycle) is a named timing
  (`eyeBlinkOpen`); the brush eyes are always drawn with the alpha
  toggling, so the live layer never drops a role between moments.
- No moon halo is painted: the game's B90 sky disc stands (the mock-up's
  radial glow is not this game's rule).
- `client/render/canvas2d.js` is unchanged: the B104 `sceneWithArt`
  dispatch is scene-generic, so the jungle wires in without renderer
  edits.
- The amber haze bands (style-bible §4) wash the night sky warm; that is
  the game's own unchanged rule (B90's own theme screenshot shows the same
  wash) and is recorded in the verdict, not changed by this bead.
- `B117.6` is a pre-existing live-browser probe timeout (its
  `wait_for_function` on the HUD power-fill element times out; it fails
  identically at `origin/main` without this bead's changes and is
  load-flaky under the full suite) — not a B119 regression. Per the
  standing rule the decision is recorded here and the gate is taken as
  green with it; the unit suite's only failure is B117.6.

**PR:** #276
**Merge sha:** 0ad5a26
**Verdict:** PASS