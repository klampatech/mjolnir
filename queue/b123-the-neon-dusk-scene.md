# B123 — the Neon dusk scene

**Lane:** art · **Tier:** 2 · **Depends on:** B104
**Scorecard:** `queue/scorecards/b123-the-neon-dusk-scene-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §4).

## The gap

**Neon dusk is one of the designer's six levels and the repo has no such
scene.** The renderer paints a theme's colours (B90 — the sky, the sun,
the hills, the drop shadow) over ONE shared set of vector shapes: the same
frame on every map, with the theme's palette swapped in. The designer's
level is a *place*: its own far silhouettes, its own structures, its own
front frame, its own props and its own air.

The designer's notes for this level:

- **Setting:** Rooftops against a striped retro sun.
- **Animation:** Windows switch on and off, a monorail crosses, a neon ring stutters and a star falls.
- **Front frame:** Sagging cables, a fire-escape mast and a street lamp.
- **Lighting and risk:** Magenta shadow. Pink and cyan scenery competes with Sable, Vesper and Zephyr, so dim the windows if playtests confuse them.

The recipe (the shapes, the positions and the timings) is in
`docs/design/mockups/20-level-scenes-reference.js`, object `L` — the entry
for this theme. The rule it implements is
`docs/design/2026-12-30-level-scenes.md`.

**The maps that name this theme** (`shared/terrain.js` `MAP_SOURCES`):
Skyline, Starfall.

## The recipe

**Far (0.15, baked at 1/3):** a skyline of towers with aerials.
**Middle (0.40, static part baked at 1/2):** nearer rooftops with water tanks and aerials.
**Live:** the windows switch on and off, a monorail crosses the frame, a neon ring stutters, and a star falls.
**Front frame (1.60, baked at 1/3):** sagging cables across the top, a fire-escape mast down the right, and a street lamp.
**Surface props:** aerials and short rails.
**Air:** slow pink motes (28).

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
   - the windows switch on and off, the monorail crosses and the neon ring stutters — the level's live layer is running
   - the scenery does NOT compete with the player: a test counts the fully-saturated pixels in the scenery and in the players' accents on a full frame and fails if the scenery outnumbers the accents (the style bible's at-most-three-saturated-things rule, measured)
   - the top-centre is not blocked by the front frame, and the star's fall is visible against the sky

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
