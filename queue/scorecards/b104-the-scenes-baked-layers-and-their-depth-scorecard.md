# B104 scorecard — the scenes' baked layers and their depth

**Bead:** `queue/b104-the-scenes-baked-layers-and-their-depth.md`
bead: B104
**Lane:** art · **Depends on:** B99

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the far and front layers are baked at 1/3 resolution and the middle at 1/2, then drawn scaled up — the offscreen canvas sizes are asserted |  |  |
| 2 | there is NO canvas blur filter in the renderer (`ctx.filter` / `filter =` on a context appears nowhere) |  |  |
| 3 | the layer geometry is 1760×720 with a 240 px left offset; the world stays 1280×720 |  |  |
| 4 | the backlight haze is the theme's sun colour, y 340 → 620, alpha 0 → 0.28 (Glacier 0.13), drawn between the middle layer and the playfield |  |  |
| 5 | the ground carries a rim line in the theme's shadow colour, 2 px, alpha 0.4, and it follows a crater |  |  |
| 6 | a surface prop belongs to a terrain column and vanishes when that column is carved; no parallax-layer element is ever solid |  |  |
| 7 | the front frame fades to 25 % while a shot is high (above mid-height), near the sides (x<180 or x>1100), or the Warden is firing — and is opaque otherwise |  |  |
| 8 | reduce motion (the setting and the media query) stops the ambient loops and the camera drift, and shots and strikes still play |  |  |
| 9 | the parallax layers carry no gameplay state — the camera offset shifts where a layer is drawn, never what it contains |  |  |
| 10 | `art/src/scenes/` exists (named in `docs/PLAN.md` §2) and the renderer resolves a scene by its id |  |  |
| 11 | the gate is green |  |  |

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

**PR:** —
**Merge sha:** —
**Verdict:** —
