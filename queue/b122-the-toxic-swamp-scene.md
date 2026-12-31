# B122 — the Toxic swamp scene

**Lane:** art · **Tier:** 2 · **Depends on:** B104
**Scorecard:** `queue/scorecards/b122-the-toxic-swamp-scene-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §4).

## The gap

**Toxic swamp is one of the designer's six levels and the repo has no such
scene.** The renderer paints a theme's colours (B90 — the sky, the sun,
the hills, the drop shadow) over ONE shared set of vector shapes: the same
frame on every map, with the theme's palette swapped in. The designer's
level is a *place*: its own far silhouettes, its own structures, its own
front frame, its own props and its own air.

The designer's notes for this level:

- **Setting:** Drowned mangroves and a rusted outflow pipe.
- **Animation:** Lantern pods bob and glow, the pipe drips, fog drifts in three bands and gas bubbles rise.
- **Front frame:** Twisted roots and reeds frame the sides and leave the top center open.
- **Lighting and risk:** Acid-green shadow. Keep fog behind the terrain so it never hides a mobile.

The recipe (the shapes, the positions and the timings) is in
`docs/design/mockups/20-level-scenes-reference.js`, object `L` — the entry
for this theme. The rule it implements is
`docs/design/2026-12-30-level-scenes.md`.

**The maps that name this theme** (`shared/terrain.js` `MAP_SOURCES`):
Deeproot, Ironshaft.

## The recipe

**Far (0.15, baked at 1/3):** a ridge and drowned trunks.
**Middle (0.40, static part baked at 1/2):** drowned mangroves with their roots, and a rusted outflow pipe on trestles.
**Live:** the lantern pods bob and glow, the pipe drips, fog drifts in three bands, and gas bubbles rise.
**Front frame (1.60, baked at 1/3):** twisted roots and reeds down both sides, with the top centre left open.
**Surface props:** reeds.
**Air:** slow green motes (30).

## What must be true

1. **The scene is selected by the theme.** Every map that names this theme
   paints this scene, and no other map does. A test over all eleven maps:
   the scene's id equals the map's theme id.

2. **The scene's data is data, not renderer code.** The level's shapes,
   positions and colours live in the scene's own module under
   `art/src/scenes/`, and the renderer draws what the module says. The
   renderer carries **no hex literal** for this level (B90's rule): the
   colours come from the generated theme data or from `art/palette.json`.

3. **The static layers are baked and the live layer is live.** The far and
   middle layers are baked through B104's mechanism (drawn small, scaled
   up); the live layer runs at the design's own timings, taken from the
   named motion timings in `art/src/ui/motion.js` — no new duration is
   invented in the renderer.

4. **The level's own behaviour happens:**
   - the lantern pods bob and glow, the pipe drips and the gas bubbles rise — the level's live layer is running
   - the fog stays BEHIND the terrain: a test asserts the fog band is drawn before the playfield, and that a mobile's pixels are never covered by a fog pixel
   - the fog drifts in THREE bands, at three depths

5. **The props belong to columns and vanish when they are carved**, through
   B104's mechanism. The scenery is never solid.

6. **Reduce motion stops this level's ambient loops**; the shot still
   flies, and the front frame still fades when the shot is high or near
   the sides.

7. **The evidence is a screenshot of the live level beside the designer's
   mockup.** One committed 1280×720 capture of the running game on a map
   with this theme, taken in a real browser, with the designer's own
   screenshot of the same level beside it, and the verdict recorded in
   `docs/playtest/screenshot-verdicts.md`. The mockup is the target, not
   a copy to paste in — the game's own rules (barrel, ballistics, crater
   size, shot speed) stay the game's.

8. **The gate is green**, and B90's theme tests stay green and untweaked.

## Out of scope

- the layer system this scene is built on (B104);
- the other five scenes (B118–B123);
- the Warden (B124) and the Warden's rules (B112);
- the mobile's tilt (B103), the ground tilt (B102) and the facing fix
  (B101);
- the mobile's draw scale (the game's scale stands — the design note §5).

## Decisions taken

- The scene's data lives in its own module under `art/src/scenes/`. It is
  NOT in `art/src/themes/` — that directory is generated from the pack
  (B90), and a hand-written module there would break the generator's
  "nothing hand-edited" guarantee.
- The level's colours come from the theme data and the palette. Where the
  mockup's own colour is not in either, it is added to
  `art/palette.json` — never inlined in the renderer.
- The mockup's terrain is a smooth fake profile; the scene is drawn over
  the **real** seeded heightmap, and the smoothing is visual only.
