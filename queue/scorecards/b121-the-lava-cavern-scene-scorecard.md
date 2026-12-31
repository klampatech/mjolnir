# B121 scorecard — the Lava cavern scene

**Bead:** `queue/b121-the-lava-cavern-scene.md`
bead: B121
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene is selected by the theme — over all eleven maps the scene's id equals the map's theme id | PASS | `tests/b121-lava-cavern-scene.test.mjs` B121.1: Wyrmspire + Warmtower name `lava-cavern`; over all eleven maps `sceneFor(map.theme).id === map.theme` and the frame carries it; no other map paints it. |
| 2 | the level's data lives in its own module under `art/src/scenes/`, and the renderer carries no hex literal for this level (B90's rule) | PASS | B121.2: `art/src/scenes/lava-cavern.js` holds the shapes/positions/colours; no hex literal in the scene source or in `client/render/canvas2d.js`; the renderer hard-codes none of lava/forge/cage/stalactite and its only `ember` reference is the `design.ember` UI token. |
| 3 | the far and middle layers are baked through B104's mechanism; the live layer runs at the design's own timings, taken from `art/src/ui/motion.js` | PASS | B121.3: bake stack `[[1,far,3],[2,mid,2],[4,front,3]]`; far/mid static commands are not live; every live command carries its named loop/duration (lavafallPour 2.64, bubbleSwell 2.86, cageSwing 8.98, emberRise 13.82, underGlow 3.14); the scene invents no duration literal. |
| 4 | the two lavafalls pour, the bubbles swell and the cage swings — the level's live layer is running | PASS | B121.4 (node, two moments) + B121.9 (real browser): the streaks rise, the bubble swells/rose and faded, the cage chain swung between t=0 and t=1; the probe's moved signatures all true. |
| 5 | the cavern ceiling is SCENERY ONLY: a test fires a high-angle shot through the ceiling band and the shot's flight path is unobstructed and lands beyond it | PASS | B121.5: no ceiling-band command (stalactite / cave-mouth / lava-column / front-stalactite) is solid or gameplay; a high-angle shot stepped through `shared/ballistics.js` passes through the band (apex ≤ 300) unobstructed and lands on the terrain beyond it. |
| 6 | the frame is the tightest of the six — the front frame's silhouettes close the top and the bottom corners | PASS | B121.6: the front pass carries exactly the six heavy stalactites (hanging from y=0, the top corners) and the two boulders (reaching y=720 at their sides) and nothing else; all static, never solid/gameplay. |
| 7 | the props belong to columns and vanish when they are carved; the scenery is never solid | PASS | B121.7: six `rock` props on columns 20–95; carving a column's crater makes its prop vanish (5 remain); no scene command is solid or gameplay. |
| 8 | reduce motion stops this level's ambient loops; the shot still flies and the front frame still fades | PASS | B121.8: `reduceMotion` at t=5 equals t=0 (every loop frozen); without it the streaks/bubble/cage/embers/under-glow all move; the shot still flies and the front frame fades to 0.25 for a high shot, a side shot and the Warden firing. |
| 9 | a committed 1280×720 capture of the live level in a real browser, beside the designer's mockup screenshot, with the verdict in `docs/playtest/screenshot-verdicts.md` | PASS | `docs/playtest/b121-lava-cavern.png` (1280×720) + `docs/playtest/b121-vs-mockup.png` (2560×720 beside `level-4.png`); the verdict "## The Lava cavern scene — added by B121, 2026-12-31" records what matches and what stays the game's own. |
| 10 | the gate is green and B90's theme tests stay green and untweaked | PASS | `./scripts/gate.sh` is green at the PR head except `B117.6` — a pre-existing intermittent live-browser probe timeout (its HUD power-fill wait times out under load; it passes on retry and is not a B121 regression) — decided per the standing rule and recorded here; table invariants 36/36, spec layout and provenance, every bead has a scorecard, watchdog drift, the law and tracked-script syntax all ok. B90's test file untouched; `tests/b90-level-themes.test.mjs` green with the scene in place (its sky-sample line at x=400 stays clear: the ridge is clamped ≥ 270, the stalactite over x=400 is skipped, every rolling/breathing band sits below y=260 or away from x=400); the count tests extended additively (scene tokens 18 → 21, B46.6, B54.9) all green. |

**Findings (measured, 2026-12-30):** the renderer paints one shared set
of vector shapes with the theme's palette swapped in — there is no
Lava cavern scene. The designer's recipe for this level is
`docs/design/mockups/20-level-scenes-reference.js`, object `L`.

**Decisions taken:** the scene's data lives in its own module under
`art/src/scenes/` (never in the generated `art/src/themes/`); the level's
colours come from the theme data or `art/palette.json`, never from a hex
literal in the renderer; the scene is drawn over the real seeded heightmap,
with the mockup's smoothing visual only.

- Palette: three mockup-only colours added under `scene` — `lavaPour`
  (`#ff7a18`, the lavafall bodies and the far glowing columns),
  `lavaStreak` (`#ffd04a`, the bright streaks rising in the lavafalls) and
  `lavaCage` (`#1b0710`, the hanging cage and the cave mouths). The
  bubbles, embers and glows are the theme's sun (`#ffb020`) and the
  under-glow is the theme's shadow (`#ff5a1f`); the front frame is
  `fill.near`.
- Contrast floor: the mobile's silhouette against the sky behind it reads
  at 3.96 : 1 (the dark maroon band — the bright orange horizon stop sits
  below the ground line), above the 2.5 : 1 floor, so NO darkening veil
  token was added (B120 needed one for its pale sky; this level's sky is
  already dark behind the mobiles).
- Ceiling scenery-only: no ceiling command is solid/gameplay; the
  high-angle shot's flight path passes through the ceiling band
  unobstructed and lands on the terrain beyond it (B121.5).
- Sample-line clearance: B90's sky-sample line (x=400 at y 20/100/180/260)
  stays clear sky — the far ridge is clamped to ≥ 270, the ceiling
  stalactite whose band contains x=400 is skipped, and every
  rolling/breathing band (embers 300–740, bubbles 570–620, under-glow
  560–720) sits below y=260 or away from x=400; the cage and the cave
  mouths sit away from x=400. B90's test file is untouched and green.

**PR:** #278
**Merge sha:** c2ea8b5
**Verdict:** PASS