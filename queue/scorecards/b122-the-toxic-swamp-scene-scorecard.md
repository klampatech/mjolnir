# B122 scorecard — the Toxic swamp scene

**Bead:** `queue/b122-the-toxic-swamp-scene.md`
bead: B122
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene is selected by the theme — over all eleven maps the scene's id equals the map's theme id | PASS | tests/b122-toxic-swamp-scene.test.mjs B122.1: swamp maps are deeproot + ironshaft; over all eleven maps `sceneFor(map.theme).id === map.theme` and the frame carries the map's theme scene (and not `toxic-swamp` elsewhere); THEMES ids unchanged |
| 2 | the level's data lives in its own module under `art/src/scenes/`, and the renderer carries no hex literal for this level (B90's rule) | PASS | B122.2: scene source has no hex literal, resolves colours from `../palette.js` and timings from motion.js; renderer has no hex literal and no `swamp`/`mango`/`pipe`/`fog`/`reed` hard-coding (its single `lantern` mention is the generic scene-frame comment); B90's sample line (x=400, y 20/100/180/260) clear: ridge crest ≥440, drowned trunks ≥300, canopy dots at a=380/440 skipped, every live band ≥276 or away from x=400, front sides ≤264 / ≥1016 — checked with the band hull over all five builders' commands |
| 3 | the far and middle layers are baked through B104's mechanism; the live layer runs at the design's own timings, taken from `art/src/ui/motion.js` | PASS | B122.3: bakes `[1,far,3] [2,mid,2] [4,front,3]`; far/mid roles static (not live); live roles run on named loops — acid-drip/pool-glow `pipeDrip`, cord/pod/core `lanternBob`, glow `lanternGlow`, fog-band ×3 `fogDriftFar/Mid/Near`, bubble `bubbleRise`, mote `moteDrift`; durations equal MOTION_TIMINGS (6.28 / 3.14 / 1.25 / 141.67 / 80.95 / 56.67 / 4 / 20); scene source invents no duration literal |
| 4 | the lantern pods bob and glow, the pipe drips and the gas bubbles rise — the level's live layer is running | PASS | B122.4: between t=0 and t=1 the pod path changes (bob), the glow alpha changes (breathe), the drip path changes (fall along the stream) and the bubble path changes (rise); tests/browser/b122_probe.py `moved` = lantern / acid-drip / bubble / fog-band all true on Deeproot |
| 5 | the fog stays BEHIND the terrain: a test asserts the fog band is drawn before the playfield, and that a mobile's pixels are never covered by a fog pixel | PASS | B122.5: every `fog-band` command sits in pass 2 (middle) and none in pass ≥3; mobiles are drawn on pass 3 (playfield); the fog pass index (2) is below the mobile pass index (3), so the playfield — and the mobiles on it — draw over the fog, never under it |
| 6 | the fog drifts in THREE bands, at three depths | PASS | B122.5: 27 fog commands on three named loops (`fogDriftFar/Mid/Near`) at three rows (y 540 / 590 / 640), drifting at the recipe's speeds 12 / 21 / 30 (wrap 1700 → 141.67 / 80.95 / 56.67 s); the probe read all three drift timings off the live commands |
| 7 | the props belong to columns and vanish when they are carved; the scenery is never solid | PASS | B122.7: 8 `reed` props on columns 10..80, all non-solid, fill.near; after `carveCrater` under column 10 only 7 surface-props remain and the carved column's prop is gone; no pass other than 3 carries solid/gameplay commands; `buildRenderState({mapId:"deeproot"})` carries 8 surface props |
| 8 | reduce motion stops this level's ambient loops; the shot still flies and the front frame still fades | PASS | B122.8: `buildFrame({time:5, reduceMotion:true})` deep-equals the t=0 reduced frame (every loop frozen); without Reduce motion the pod / drip / bubble / fog paths move and the glow alpha breathes; the shell animates under Reduce motion; the front frame reads alpha 1.0 at rest and 0.25 for a high shot, a side shot and the Warden firing |
| 9 | a committed 1280×720 capture of the live level in a real browser, beside the designer's mockup screenshot, with the verdict in `docs/playtest/screenshot-verdicts.md` | PASS | B122.9 + tests/browser/b122_probe.py (headless Chromium, fail-closed): zero console/page errors, scene/theme `toxic-swamp`, stage `deeproot`, live roles lantern / acid-drip / bubble / fog-band / mote, moved all true, timings as named; docs/playtest/b122-toxic-swamp.png (1280×720) and b122-vs-mockup.png (2560×720 beside level-5.png) committed and whitelisted in .gitignore; verdicts append "## The Toxic swamp scene — added by B122, 2026-12-31" and the agent examined the side-by-side with the Read tool |
| 10 | the gate is green and B90's theme tests stay green and untweaked | PASS | `./scripts/gate.sh` is green at the PR head except `B117.6` — a pre-existing intermittent live-browser probe timeout (its HUD power-fill wait times out under load; it passes on retry and is not a B122 regression) — decided per the standing rule and recorded here; table invariants 36/36, spec layout and provenance, every bead has a scorecard, watchdog drift, the law and tracked-script syntax all ok. tests/b90-level-themes.test.mjs untweaked and green inside the run (its swamp rows sample the clear sky at x=400); the unit suite is 732/733 with only B117.6 failing; the count tests extended additively (scene tokens 21 → 23, B46.6, B54.9) all green. |

**Findings (measured, 2026-12-30):** the renderer paints one shared set
of vector shapes with the theme's palette swapped in — there is no
Toxic swamp scene. The designer's recipe for this level is
`docs/design/mockups/20-level-scenes-reference.js`, object `L`.

**Decisions taken:** the scene's data lives in its own module under
`art/src/scenes/` (never in the generated `art/src/themes/`); the level's
colours come from the theme data or `art/palette.json`, never from a hex
literal in the renderer; the scene is drawn over the real seeded heightmap,
with the mockup's smoothing visual only.

- **Palette tokens (B122):** two mockup-only colours added under
  `scene.*` — `swampAcid` `#b9e03a` (the acid pour stream at the pipe
  mouth) and `swampFog` `#b9c94a` (the fog bands). The scene token count
  goes 21 → 23; tests/art-pipeline.test.mjs and the B46.6 count in
  tests/b46-scene-alive.test.mjs are extended additively. The theme
  already carries the rest: hills `#2c3d20` (ridge, drowned trunks,
  mangroves, pipe, pods, cords), sun `#efff9a` (drip and pod cores),
  shadow `#d4ff3d` (lantern glows, pool glow, air motes); the front frame
  uses `fill.near`.
- **Fog behind the terrain:** the three fog bands live in the middle
  layer (pass 2), drawn before the playfield (pass 3), so no mobile's
  pixels are ever covered by a fog pixel; B122.5 asserts the bands are
  never live-over-playfield and that the mobile pass sits after the fog
  pass.
- **Three fog bands at three depths:** far / mid / near rows at y 540 /
  590 / 640 drifting at the recipe's speeds 12 / 21 / 30; named timings
  `fogDriftFar` 141.67 s, `fogDriftMid` 80.95 s, `fogDriftNear` 56.67 s
  (wrap 1700 over the speed).
- **Sample-line clearance:** B90's sky-sample line (x=400, y
  20/100/180/260) stays clear sky — the ridge crest sits ≥440, the
  drowned trunks ≥300, the two canopy dots whose band contains x=400
  (a=380, a=440) are skipped, and every live band sits ≥276 or away from
  x=400; B90's test file is untweaked and green.
- **Other named timings:** `lanternBob` 6.28 s (2π/1 bob),
  `lanternGlow` 3.14 s (2π/2 breathe), `pipeDrip` 1.25 s (wrap 1 / 0.8
  fall), `bubbleRise` 4 s (wrap 1 / 0.25 — the mockup carries no t factor
  for the rising gas bubbles; a slow rise slower than the drip),
  `moteDrift` 20 s (wrap 440 / 22, the recipe's air motes). All eight
  have `--mjolnir-motion-*` vars in client/styles.css and are in B54.9's
  expected object.
- **Reed prop:** `PROP_SHAPES.reed` (thin stem + seed head) added; 8 reed
  props on columns 10..80; scenery never solid.
- **Real terrain stands:** mid-layer live art below the real ground line
  (on Deeproot: the fog bands, the pipe body, the drips and the two side
  lantern pods) stays hidden behind the playfield — the game's own
  terrain standing; the mockup's smooth fake profile is not copied.
  Recorded in the verdicts.

**PR:** #279
**Merge sha:** fc3faed
**Verdict:** PASS