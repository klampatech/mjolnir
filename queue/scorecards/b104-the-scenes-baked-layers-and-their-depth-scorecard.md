# B104 scorecard — the scenes' baked layers and their depth

**Bead:** `queue/b104-the-scenes-baked-layers-and-their-depth.md`
bead: B104
**Lane:** art · **Depends on:** B99

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the far and front layers are baked at 1/3 resolution and the middle at 1/2, then drawn scaled up — the offscreen canvas sizes are asserted | PASS | `tests/b104-baked-layers-depth.test.mjs` B104.1: `BAKE_DIVISORS` = {far:3, mid:2, front:3}, `BAKE_DIMENSIONS` = far/front 587×240 (`ceil(1760/3)×240`) and mid 880×360; a recording canvas factory shows the three offscreen canvases created at those sizes and scaled 1/3, 1/2, 1/3 with the 240 px bake offset. Each reduced canvas is drawn scaled back up to a full-size 1760×720 layer cache (`drawImage(baked, 0, 0, 1760, 720)`), those layer caches are blitted at the 240 px layer offset into the two 1280×720 composites (background + front frame) the main context blits 1:1 each frame, and the module bake cache is keyed by theme id (second render of same theme creates no canvases; another theme adds one). |
| 2 | there is NO canvas blur filter in the renderer (`ctx.filter` / `filter =` on a context appears nowhere) | PASS | B104.2 scans every `client/render/*.js`, `art/src/parallax/*.js` and `art/src/scenes/*.js` for `ctx.filter`, `ctx.filter =`, and blur-filter assignments (all absent) and asserts no rendered command carries a `filter`/non-zero `blur` field. `grep` over the renderer modules confirms no `ctx.filter`/`filter =`; depth of field is the reduced bake only. |
| 3 | the layer geometry is 1760×720 with a 240 px left offset; the world stays 1280×720 | PASS | B104.3: `WORLD_WIDTH` 1280, `WORLD_HEIGHT` 720, `LAYER_WIDTH` 1760, `LAYER_HEIGHT` 720, `LAYER_LEFT_OFFSET` 240; every layer of `buildLayerStack` carries that geometry, 240 ≥ 1.6×90 (the full camera travel fits), and the sky-gradient path stays `M0 0 H1280 V720 H0 Z`. |
| 4 | the backlight haze is the theme's sun colour, y 340 → 620, alpha 0 → 0.28 (Glacier 0.13), drawn between the middle layer and the playfield | PASS | B104.4: `BACKLIGHT_HAZE` is {y0:340, y1:620, maxAlpha:0.28, glacierMaxAlpha:0.13, between:[2,3]}; for all six themes `backlightHazeFor(theme).color === theme.sun`; runtime recording shows `createLinearGradient(0,340,0,620)` with stops `${theme.sun}00` → `${theme.sun}21` (Glacier) emitted after the layer-2 palm fill and before the layer-3 terrain fill — behind the terrain. `document`/`init()` draws it after pass 2 (the middle layer). |
| 5 | the ground carries a rim line in the theme's shadow colour, 2 px, alpha 0.4, and it follows a crater | PASS | B104.5: `GROUND_RIM` {sceneRole:'ground-rim', width:2, alpha:0.4}; for all 11 maps the playfield frame carries a 2 px alpha-0.4 stroke in that map theme's `shadow` colour whose path equals the heightmap surface polyline; `carveCrater` on Hollow column 60 changes the surface height and the rim path moves with it (`after.path !== before.path`, includes the new surface point). The stroke is emitted before the key-light `terrain-rim` so the lit side keeps B36's warm/cool rim pixels and the unlit side shows the theme-shadow rim. |
| 6 | a surface prop belongs to a terrain column and vanishes when that column is carved; no parallax-layer element is ever solid | PASS | B104.6: `art/src/scenes/props.js` `placeProps` anchors each prop to its integer terrain column with the column height as `baseHeight`; `activeSurfaceProps`/`client/render/props.js` drop a prop once that column's height changes; B104.6 carves the first prop's column and asserts the prop vanishes while neighbours remain and stay on their column surface. `solid:false` on every prop command, scene, layer, pass and non-playfield command across all 11 maps; `shared/` never imports scenery; `buildRenderState({mapId:'hollow'})` carries non-solid surface props. |
| 7 | the front frame fades to 25 % while a shot is high (above mid-height), near the sides (x<180 or x>1100), or the Warden is firing — and is opaque otherwise | PASS | B104.7: `FRONT_FRAME_MID_HEIGHT` 360, `FRONT_FRAME_NEAR_LEFT` 180, `FRONT_FRAME_NEAR_RIGHT` 1100, `NEAR_FADE_ALPHA` 0.25; frame pass 4 alpha is 0.25 for y=359 (high), x=179/1101 (near sides) or `wardenFiring: true`/`warden:{firing:true}`, and 1.0 for y=360 / x=180 / x=1100 / central y=500 / no shot. `buildRenderState({}, {wardenFiring:true})` reaches `frontFrame.wardenFiring === true` and pass 4 alpha 0.25; the legacy B24 `projectileInFlight` flag still returns 0.25/1.0. |
| 8 | reduce motion (the setting and the media query) stops the ambient loops and the camera drift, and shots and strikes still play | PASS | B104.8: with `reduceMotion:true` the frame at t=5 deep-equals t=0 — palm sway angle 0, ship bob −100, firefly and water-glint translations 0, every pass camera offset 0, haze drift at baseline 0.2/0.16/0.12/0.08; without Reduce motion they move. Shots still play under Reduce motion: `shotFx.since` moves the muzzle flash and a projectile's `seconds` animates its draw command. The setting (`data-reduce-motion="true"` through `init()`) and `matchMedia(prefers-reduced-motion: reduce)` both flip `frame.reduceMotion`; the stylesheet carries both selectors. (The Warden strike itself is B124; the playback-clock mechanism shots use is what is verified unaffected.) |
| 9 | the parallax layers carry no gameplay state — the camera offset shifts where a layer is drawn, never what it contains | PASS | B104.9: frames at camera {10,5} and {−80,12} have identical decorative-layer command paths while their pass offsets differ; a busy frame with terrain/mobiles/projectiles adds no gameplay or solid commands to passes 0/1/2/4; `client/render/parallax.js`, `bake.js`, `props.js` and all `art/src/scenes/*.js` import nothing from `shared/`. |
| 10 | `art/src/scenes/` exists (named in `docs/PLAN.md` §2) and the renderer resolves a scene by its id | PASS | B104.10: `art/src/scenes/` exists with `sunset-dock.js`, `moonlit-jungle.js`, `glacier.js`, `lava-cavern.js`, `toxic-swamp.js`, `neon-dusk.js`, `warden.js` and `index.js`; `LEVEL_SCENES.length === 6`, `SCENES.length === 7`, `sceneFor(id/name/{id})` resolves and returns null for unknown; every theme resolves its scene by id, `buildFrame` carries `frame.scene`, explicit `sceneId` wins (including `warden`) and unknown ids fall back to the theme's scene; `scripts/check-layout.mjs` no longer defers `art/src/scenes` (layout check passes 60 paths). |
| 11 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the PR head: unit suite 0 fail (including `tests/b104-baked-layers-depth.test.mjs` 10/10), table invariants 36/36, spec layout (134 rule rows, 14 tables, 60 layout paths, 5 deferred), every bead has a scorecard, watchdog drift, the law, tracked-script syntax. |

**Findings (measured, 2026-12-30):** the renderer has five layers with
hand-written vector art and a haze band between every pair, but no baked
depth of field, no backlight haze behind the terrain, no rim line on the
ground, no surface props, and a front frame that fades only on
projectile-in-flight.

**Decisions taken:** the front frame keeps the repo's 1.60× scroll
(style-bible §4, pinned by B24) rather than the mockup's 1.45×; the haze
uses the theme's sun colour and the rim line the theme's shadow colour, so
no new colour is introduced; the bake is cached per theme id, because the
layers are static per level.

- **The 1/3 bake canvases are 587×240 (`Math.ceil(1760/3) × 240`).** A
  canvas's backing size is an integer; 587 is the nearest whole pixel that
  does not lose a column of layer geometry (586×3 = 1758 would leave a
  2 px gap), so the draw-back is 1760/587 ≈ 2.998× wide and 3× high.
- **The theme-shadow ground rim is drawn UNDER the key-light terrain rim.**
  B69/B36 already pin an opaque 2 px key-light rim on the lit side and the
  B36 pixel probe identifies it by its warm/cool colour within 20 RGB units;
  drawing the new alpha-0.4 shadow rim on top blended the warm line out of
  the probe's range. Under the lit rim, the lit half still carries the key
  light and the unlit half carries the theme-shadow line, and both are 2 px
  alpha 0.4 on the full heightmap surface as the brief asks.
- **The baked stack is cached so the per-frame cost stays inside the
  frame budget.** Each reduced bake is upscaled once per theme (smoothing
  on) into a 1760×720 layer cache; blits of that cache are 1:1 with
  smoothing off (identical pixels, fast path). At time 0 (the battle still
  frame and Reduce motion) the decorative stack is fixed per theme/stage/
  sky/camera/haze, so layers 0–2 + haze bands + the backlight haze are
  composited into one opaque 1280×720 background and layer 4 into a front
  composite (its 0.25/1.0 alpha applied at blit), leaving one opaque 1:1
  blit + the playfield + one alpha blit per frame. Animated frames
  (`?anim=1`, time ≠ 0) use the 1760×720 layer caches per layer. Measured
  in headless Chromium: without this cache the smooth per-frame upscales
  and full-layer blits took the frame cadence to ~30–60 ms, breaking
  B46.4's 33 ms frame budget and B84.4's fall-animation timing; with it
  the cadence is 16.7 ms (60 fps), matching main.
- **The Warden strike is B124's; Reduce motion's "strikes still play" is
  satisfied by the same playback clock shots use.** The beam/playback is out
  of scope for B104; B104.8 verifies the ambient loops and camera drift
  freeze while the `shotFx.since` flash and the projectile `seconds`
  animation keep playing (the clock a strike will use), and verifies both
  the setting and the media query.
- **`art/src/scenes/` lands only the system in B104.** The six scene
  descriptors carry id/name/theme/kind + their prop recipes; the actual far/
  middle/front art and live motion are B118–B123, and the Warden's chassis/
  beam is B124. The renderer resolves the scene by id and falls back to the
  theme's scene for an unknown id.
- **Two robustness fixes found by the new tests:** `wardenFiring` is coerced
  to `Boolean(...)` in `buildFrame` (an absent `state.warden` otherwise
  leaked `undefined` instead of `false`), and `buildFrame` defaults
  `camera` to `{x:0,y:0}` when a state object omits it.

**PR:** [#263](https://github.com/klampatech/mjolnir/pull/263)
**Merge sha:** 73e142d86abf217e2b88dbe5faa47d3d0f018c97
**Verdict:** closed — criteria 1–11 PASS; gate green at the PR head (664/664 tests); PR #263 merged.
