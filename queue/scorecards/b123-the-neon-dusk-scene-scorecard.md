# B123 scorecard — the Neon dusk scene

**Bead:** `queue/b123-the-neon-dusk-scene.md`
bead: B123
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene is selected by the theme — over all eleven maps the scene's id equals the map's theme id | PASS | tests/b123-neon-dusk-scene.test.mjs B123.1: the Neon dusk maps are skyline + starfall; over all eleven maps `sceneFor(map.theme).id === map.theme`, the frame carries the map's theme scene and no other map paints `neon-dusk`; THEMES ids unchanged |
| 2 | the level's data lives in its own module under `art/src/scenes/`, and the renderer carries no hex literal for this level (B90's rule) | PASS | B123.2: `art/src/scenes/neon-dusk.js` has no hex literal, resolves colours from `../palette.js` and timings from motion.js; renderer has no hex literal and no neon/monorail/rooftop/tower/window hard-coding; renderer unchanged (scene-generic `sceneWithArt`); B90's sky-sample line (x=400, y 20/100/180/260) clear — far crest 320..330 and towers ≥300, mid rooftops ≥362, live bands below y=300 or away from x=400 (star x 600..1180, y 8..240), front only thin 4 px cables crossing the column, passing between the sample ys (curve y 77.5/116.1/154.7/193.3 at x=400) |
| 3 | the far and middle layers are baked through B104's mechanism; the live layer runs at the design's own timings, taken from `art/src/ui/motion.js` | PASS | B123.3: bakes `[1,far,3] [2,mid,2] [4,front,3]`; far hills/tower/tower-aerial and mid rooftop/rooftop-step/monorail-track/ring-mast/street-post are static (not live); live roles run on named loops — window `windowSwitch` 15.71, monorail-car/light `monorailCross` 13.68, neon-ring/ring-glow `neonRing` 5 and `neonRingStutter` 0.12, falling-star `starFall` 4 and `starFallSpan` 0.7, mote `neonMotes` 77.78; scene source invents no duration literal |
| 4 | the windows switch on and off, the monorail crosses and the neon ring stutters — the level's live layer is running | PASS | B123.4: between t=0 and t=1 five windows switch off and nine switch on (t=0: 74 lit; t=1: 78 lit), all dimmed at alpha 0.55 with palette pink/cyan fills; monorail car moves from x=-500 at t=0 to x≈260 at t=4 (crossing the frame); ring alpha 0.2 at t=0 and t=5, 0.75 at t=0.5 and t=5.5, stroke theme.shadow width 5, three painted glow discs; tests/browser/b123_probe.py `moved` = window / monorail-car true on Skyline, liveRoles include window, monorail-car, monorail-light, neon-ring, ring-glow, mote |
| 5 | the scenery does NOT compete with the player: a test counts the fully-saturated pixels in the scenery and in the players' accents on a full frame and fails if the scenery outnumbers the accents (the style bible's at-most-three-saturated-things rule, measured) | PASS | B123.5 + tests/browser/b123_probe.py SATURATION_JS (real Chromium, 1280×720, full 4v4 roster at live time 0.5 s, both frames rendered through the real renderer pipeline): fully-saturated = HSV saturation ≥ 0.55 and value ≥ 0.6. Measured: scenery visible 1,725 (2,430 with no mobiles) vs players' accents 8,878; at HSV saturation 0.6: 1,325 vs 8,197; at 0.5: 1,806 vs 9,164 — the scenery never outnumbers the accents. Windows dimmed to 55 % alpha per the designer's risk note; the neon ring's magenta stroke is the only saturated scenery |
| 6 | the top-centre is not blocked by the front frame, and the star's fall is visible against the sky | PASS | B123.6: no solid front-frame shape (fire escape mass/landings, street-lamp pole/arm/head/base, x ≤ 30 or x ≥ 1150) intersects the top-centre band x 280..1000, y 0..260; only the four 4 px cables cross it, covering 6.25% < 10% of the band and passing between B90's sample ys; the star is light `scene.neonStar` (#ffe6f6) with contrast 4.11:1 ≥ 2.5 against the sky, its whole fall sits above every far tower (y ≤ 240 < 300) and the 340 horizon; the probe rendered the star in the real browser at t=0.5: 34 lit pixels against the star-less sky, contrast 4.11 |
| 7 | the props belong to columns and vanish when they are carved; the scenery is never solid | PASS | B123.7: 12 props (2 `aerial`, 10 `rail`) on columns 12..122, all non-solid, fill.near; after `carveCrater` under the first prop's column only 11 surface-prop commands remain and the carved column's prop is gone; every non-playfield pass has no solid/gameplay commands; `buildRenderState({mapId:"skyline"})` carries 12 surface props |
| 8 | reduce motion stops this level's ambient loops; the shot still flies and the front frame still fades | PASS | B123.8: `buildFrame({time:5, reduceMotion:true})` deep-equals the t=0 reduced frame (every loop frozen); without Reduce motion the windows switch, monorail crosses, ring stutters, star falls and motes drift; the shell animates under Reduce motion; the front frame reads alpha 1.0 at rest and 0.25 for a high shot, a side shot and the Warden firing |
| 9 | a committed 1280×720 capture of the live level in a real browser, beside the designer's mockup screenshot, with the verdict in `docs/playtest/screenshot-verdicts.md` | PASS | B123.9 + tests/browser/b123_probe.py (headless Chromium, fail-closed): zero console/page errors, scene/theme `neon-dusk`, stage `skyline`, live roles above, moved window + monorail true, timings as named; docs/playtest/b123-neon-dusk.png (1280×720) and b123-vs-mockup.png (2560×720 beside level-6.png) committed and whitelisted in .gitignore; verdicts append "## The Neon dusk scene — added by B123, 2026-12-31" and the agent examined the side-by-side with the Read tool |
| 10 | the gate is green and B90's theme tests stay green and untweaked | PASS | `./scripts/gate.sh` green at the PR head (see the PR); tests/b90-level-themes.test.mjs untweaked and green — its live probe confirms skyline's sky samples, sun disc and hills count (the far horizon ridge in theme.hills supplies the hills pixels); the count tests extended additively (scene tokens 23 → 29, B46.6, art-pipeline, B54.9 motion timings) all green |

**Findings (measured, 2026-12-30):** the renderer paints one shared set
of vector shapes with the theme's palette swapped in — there is no
Neon dusk scene. The designer's recipe for this level is
`docs/design/mockups/20-level-scenes-reference.js`, object `L[5]`.

**Decisions taken:** the scene's data lives in its own module under
`art/src/scenes/` (never in the generated `art/src/themes/`); the level's
colours come from the theme data or `art/palette.json`, never from a hex
literal in the renderer; the scene is drawn over the real seeded heightmap,
with the mockup's smoothing visual only.

- **Palette tokens (B123):** six mockup-only colours added under
  `scene.*` — `neonTower` `#4a1c68` (far skyline towers and aerials),
  `neonNight` `#1d0a30` (live track, ring mast, street posts, monorail
  body), `neonWindowPink` `#ffb0d8` and `neonWindowCyan` `#8ff3ff` (the
  windows), `neonMonorailLight` `#ffd9f0` (the monorail light strip) and
  `neonStar` `#ffe6f6` (the falling star). Scene token count goes 23 → 29;
  tests/art-pipeline.test.mjs, tests/b46-scene-alive.test.mjs and the
  B54.9/B46.6 expected lists are extended additively. The theme already
  carries the rest: hills `#2a0f45` (far horizon ridge and mid rooftops),
  sun `#ff9ad5` (air motes), shadow `#ff4fd8` (neon ring and its painted
  glow); the front frame and props use `fill.near`.
- **Horizon ridge in theme.hills:** B90.3 requires every map's far layer
  to carry a `hills` command filled in the theme's hills colour and B90.7
  counts painted hills pixels in y 240..338. A low horizon ridge (y 330,
  amplitude 10, step 80, crest 320..330) is drawn first on the far layer
  in theme.hills, behind the recipe's `neonTower` towers; it adds no shape
  to the tower recipe and keeps B90 green untweaked.
- **Windows dimmed:** drawn at 55 % alpha (the palette keeps the
  designer's pink/cyan). The designer's risk note says pink and cyan
  scenery competes with Sable, Vesper and Zephyr; the measured saturation
  budget (B123.5) holds at 1,725 visible scenery saturated pixels vs 8,878
  accent pixels.
- **Painted ring glow:** the recipe's radial glow is painted as three
  concentric discs (radii 120/80/40, alpha 0.08/0.10/0.12) — no radial
  gradient, no canvas filter (B58's rule); the ring stroke stutters 0.2 for
  0.12 s of each 5 s cycle, 0.75 otherwise.
- **Named timings:** `windowSwitch` 15.71 s (2π/0.4), `monorailCross`
  13.68 s (2600/190), `neonRing` 5 s, `neonRingStutter` 0.12 s, `starFall`
  4 s, `starFallSpan` 0.7 s, `neonMotes` 77.78 s (wrap 1400/18). All seven
  have `--mjolnir-motion-*` vars in client/styles.css and are in B54.9's
  expected object. The monorail uses the wrap 2600 over `monorailCross` as
  its speed (190 px/s), so the period comes from the named timing.
- **Star:** visible for the first 0.7 s of each 4 s cycle, falling from
  (1100, 40) to (600, 240) — always above the far skyline (min top 300)
  and the 340 horizon; its colour is scene.neonStar; measured 34 lit pixels
  and 4.11:1 contrast against the star-less sky in the real browser.
- **Props:** `PROP_SHAPES.aerial` (mast + round tip) and `PROP_SHAPES.rail`
  (short bar) added; 12 props on columns 12..122, aerials on indices 0 and
  6 (columns 12 and 72), rails on the rest; scenery never solid.
- **Real terrain stands:** on Skyline the terrain surface sits above the
  monorail track/cars (y 478..514) and the window band (y 560..660), so
  those live commands stay hidden behind the playfield — the game's own
  terrain standing, the mockup's smooth fake profile is not copied; the
  probe's frame test and offscreen full-frame render prove the live layer
  runs. The game's amber haze bands wash the purple sky toward the game's
  warm tint (unchanged since B90); recorded in the verdicts.

**PR:** #280
**Merge sha:** 556ec344d425858437e176a5ce452692ebfea680
**Verdict:** closed
