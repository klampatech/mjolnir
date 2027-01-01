# B144 — each level has its own sun

**Lane:** art · **Tier:** 2 · **Depends on:** B141
**Scorecard:** `queue/scorecards/b144-each-level-has-its-own-sun-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the B141 verification pass. B141's own
brief recorded this one under "Also seen, for the record (not this bead)".

## The gap

The renderer draws **one** sun for all six levels: a single disc of
`SUN_RADIUS = 120` sitting on the horizon at `y = 340`, with only its `x`
moving a little between maps (`stage.sunX`, 560–760).

The mockup gives **every level its own sun** — its own position *and* its
own radius:

| level | mockup sun `[x, y, r]` | what the build draws |
|---|---|---|
| Sunset dock | `[900, 520, 75]` | a 120 px disc at `y = 340` |
| Moonlit jungle | `[330, 190, 70]` | a 120 px disc at `y = 340` |
| Glacier | `[1040, 170, 42]` | a 120 px disc at `y = 340` |
| Lava cavern | `[640, 610, 90]` | a 120 px disc at `y = 340` |
| Toxic swamp | `[880, 230, 60]` | a 120 px disc at `y = 340` |
| Neon dusk | `[640, 470, 130]` | a 120 px disc at `y = 340` |

The source of those numbers is the designer's own reference implementation,
`docs/design/mockups/20-level-scenes-reference.js` (`sun: [x, y, r]` in each
scene's block) — the readable version of the six mockup PNGs.

The gap is not only the size. The mockup's Glacier sun is a **small pale
moon high in the sky** (`[1040, 170, 42]`) and its Lava cavern sun is
**low, near the ground** (`[640, 610, 90]`); the build paints the same
120 px white-ish disc on the horizon line in every level, so a glacier
reads as a sunset and a lava cave reads as a noon.

## What the bead must fix

1. **Each level's sun is the mockup's own sun** — the same position and
   the same radius, per level, read from the mockup rather than invented.
2. **The sun is where the mockup puts it.** The mockup's Glacier sun is
   near the top of the frame and its Lava cavern sun near the bottom; the
   build's is always on the horizon line at `y = 340`.
3. **The radius is the mockup's radius** — 42 px in Glacier, 130 px in
   Neon dusk, and the four in between.
4. **The proof is behavioural and it READS the mockup.** A test opens
   `docs/design/mockups/20-level-scenes/level-N.png` and compares the
   rendered sun against it — the same rule B141's criteria 7 and 8 set
   ("the mockup half must be READ by a test, not just pasted in"). A test
   that greps the source for a coordinate is not a proof that the frame
   carries the sun.

## Constraints

- **No glow.** The mockup also gives its sun a glow
  (`glow(g, a + p(.05), b, r * 4, th.sun, .5)`), and the repo deliberately
  has none — `client/render/canvas2d.js`: *"Light is painted, not glowed:
  no radial gradients"*. That rule stands: this bead is about the sun's
  **position and radius**, not about adding a glow.
- **The six mockup scenes are six themes, and the repo has ten maps.**
  `shared/terrain.js` gives every map one of the six themes, so two maps
  that share a theme share a sun. The mockup defines six scenes, not ten,
  so the sun belongs to the **theme**, not to the map — put it beside
  `theme.hills` and `theme.sun`, in the generated theme data, and let the
  maps inherit it.
- **B141's fix must not regress.** The sky still carries the theme's own
  gradient, the haze still clips at the horizon, and the six levels still
  read as six levels.

## Also seen, for the record (not this bead)

- **The Glacier whale is in the frame but not on the screen** — the scene
  carries the whale (6 commands), the aurora (3), 6 ice spikes, 30
  icicles and the snow at two depths, but the whale is hidden behind the
  ice shelf, and the build has no ice *wall* with the whale in it the way
  the mockup does.
