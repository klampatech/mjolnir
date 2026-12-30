# B104 — the scenes' baked layers and their depth

**Lane:** art · **Tier:** 2 · **Depends on:** B99
**Scorecard:** `queue/scorecards/b104-the-scenes-baked-layers-and-their-depth-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §1).

## The gap

The renderer has five parallax layers with hand-written vector art
(`art/src/parallax/`, `art/src/stage-art.js`) and a haze band between
every pair of layers. It has **no depth of field, no backlight haze behind
the terrain, no rim line on the ground, no surface props, and a front
frame that fades only while a projectile is in the air.**

The designer's stack (the six scenes that follow, B105–B110, are built on
it):

| Layer | Scroll | Bake | Content |
|---|---|---|---|
| Sky, sun | 0 (sun 0.05) | none | the theme's gradient and sun disc |
| Far | 0.15 | 1/3 | the level's far silhouettes |
| Middle | 0.40 | 1/2 (static part) | the level's structures; the animated part is live |
| Backlight haze | 0 | none | the theme's sun colour, y 340 → 620, alpha 0 → 0.28 (Glacier 0.13) |
| **Terrain, mobiles, shots** | 1.00 | none | the fight; the rim line is the theme's shadow colour, 2 px, alpha 0.4 |
| Particles | 0 | none | above the gameplay, small |
| Front frame | 1.45 | 1/3 | the top and corners; alpha 0.25 while a shot is high or near the sides, or the Warden is firing |

**Depth of field is a bake, not a filter.** Far, middle and front are drawn
once at a reduced size and scaled up. There is no canvas blur filter
anywhere — `ctx.filter` must not appear in the renderer.

## What must be true

1. **The layers are baked by drawing small and scaling up.** The far and
   front layers are rendered at 1/3 resolution, the middle at 1/2, and
   drawn scaled up to full size. A test asserts the offscreen canvases'
   sizes (1760/3 × 720/3 and 1760/2 × 720/2) and that the renderer draws
   them scaled back up.

2. **There is no canvas blur filter.** `ctx.filter` (and `filter =` on a
   context) does not appear in the renderer. The depth of field is the
   bake, and the bake is the only depth of field.

3. **The layer geometry is 1760 × 720 with a 240 px left offset**, so a
   layer can slide the full ±90 px of camera travel without showing a
   gap. The world stays 1280 × 720.

4. **The backlight haze sits behind the terrain** — a gradient in the
   theme's **sun** colour from y 340 to y 620, alpha 0 → 0.28 (Glacier
   0.13), drawn between the middle layer and the playfield. It is the
   theme's colour, so it changes with the map.

5. **The ground carries a rim line**: the theme's **shadow** colour, 2 px
   wide, at alpha 0.4, along the surface. It is drawn from the heightmap,
   so it follows a crater.

6. **Surface props belong to a column and vanish when it is carved.** The
   mechanism is landed here: a prop is anchored to a terrain column, and
   when that column's height changes the prop is gone. Background scenery
   is **never** solid — nothing in a parallax layer can block a shot.

7. **The front frame fades to 25 %** while a shot is **high** (above the
   frame's mid-height), **near the sides** (x < 180 or x > 1100), or the
   **Warden is firing**. Otherwise it is fully opaque.

8. **Reduce motion stops the ambient loops and the camera drift**; shots
   and strikes still play. The media query and the setting both work.

9. **Parallax geometry is never derived from the simulation.** The camera
   offset shifts *where* a layer is drawn, never *what* it contains. The
   renderer imports no gameplay state into a decorative layer.

10. **The scene system's home exists.** `art/src/scenes/` (named in
    `docs/PLAN.md` §2) holds the six level scenes and the Warden; the
    renderer resolves a scene by its id. The directory is in the layout's
    deferred list until this bead lands it.

11. **The gate is green.**

## Out of scope

- the six level scenes (B105–B110) — this bead lands the **system** they
  are built on: the bake, the haze, the rim line, the prop mechanism and
  the front frame's fade;
- the Warden (B111);
- the mobile's tilt (B103);
- the playfield's own art, which is B69 and B89's business.

## Decisions taken

- The **front frame keeps the repo's 1.60× scroll** (style-bible §4,
  pinned by B24's tests) rather than the mockup's 1.45×. The difference is
  not visible at the frame's edges, and the repo's value is the one with a
  test behind it. See the design note §5.
- The backlight haze uses the theme's **sun** colour (the mockup's
  `th.sun`) and the rim line uses the theme's **shadow** colour (the
  mockup's `th.shadow`) — both already in the generated theme data, so no
  new colour is introduced.
- The bake is a **module-level cache** keyed by the theme id: the layers
  are static per level, and a per-frame bake would be a per-frame cost for
  a picture that never changes.
