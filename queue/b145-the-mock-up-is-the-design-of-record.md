# B145 — the mock-up is the design of record

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b145-the-mock-up-is-the-design-of-record-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups.

## The gap

The repo's design of record for the levels is
`docs/design/mockups/20-level-scenes-reference.js` — the **first** version
of the mock-up, six levels, one art pass.

The designer has since produced the **fourth** version: one HTML file,
`docs/design/mockups/2027-01-01-level-mockups.html`, with **eleven**
levels and four art passes over them. It is a different artifact, not an
edit of the old one:

- it draws a **level picker** for all eleven levels, and each level's own
  four design notes (setting, animation, front frame, lighting and risk);
- it carries **five levels the game has never had** — Rosewreck shore,
  Terracotta noon, Windmill meadow, Starfall crater, Iron headframe;
- it **swaps Hollow and Harbour Town**;
- it revises the art of the first six ("what changed in the first six":
  Harbour's varied boats and lighthouse, Jungle's rooted trees and carved
  head, Glacier's whale *inside* the ice, Lava's coiled spire and lake,
  Swamp's lanterns and pipe tank, Neon's rooftop billboard).

A lane that reads the old reference file is reading the wrong design.

## What the bead must fix

1. **The mock-up is committed** at
   `docs/design/mockups/2027-01-01-level-mockups.html` — the design of
   record for the levels — **together with the eleven reference frames**
   at `docs/design/mockups/2027-01-01-level-mockups/level-N.png`, one per
   level, captured from the mock-up itself at 1280x720 with motion
   stopped. Those frames are what the comparison harness measures the
   game against, so they have to be in the repo rather than re-derived
   on every run.
2. **The old reference is marked superseded.**
   `docs/design/mockups/20-level-scenes-reference.js` stays in the repo
   (it is the v1 the first six scenes were ported from) but every header
   says it is the FIRST version and that the HTML supersedes it.
3. **The eleven maps, eleven levels and eleven themes are written down**,
   in `docs/design/2027-01-01-level-mockups.md`, as the table the mock-up
   states:

   | map | theme | mock level |
   |---|---|---|
   | Hollow | `moonlit-jungle` | 1 |
   | Harbour Town | `sunset-dock` | 2 |
   | Serenity | `glacier` | 3 |
   | Skyline | `neon-dusk` | 4 |
   | Hero's Shore | `rosewreck-shore` | 5 |
   | Deeproot | `toxic-swamp` | 6 |
   | Wyrmspire | `lava-cavern` | 7 |
   | Warmtower | `terracotta-noon` | 8 |
   | Practice Slope | `windmill-meadow` | 9 |
   | Starfall | `starfall-crater` | 10 |
   | Ironshaft | `iron-headframe` | 11 |

   The "mock level" column is the mock-up's own `#level-N` hash, which is
   what the comparison harness loads.
4. **The mock-up's own rules are copied into the design doc**: the layer
   stack and parallax shares, the depth-of-field baking ratios, the ground
   orientation, the contrast rule, the destructible-ground rule, the front
   frame, the character light, the colour budget, reduce motion, and what
   the mock-up explicitly does NOT design (stage hazards, weather events,
   sound, narrow-screen cropping).
5. **The mock-up's handoff list is recorded**, including the parts the
   game has not built yet: the five new palettes, the map-to-theme
   reassignment, the per-level `far`/`mid`/`live`/`front`/`prop`/`air`
   functions to port, the seeds and draw order that make the bakes match,
   and the instruction to update the tests that expect six themes.

## Constraints

- **The mock-up is a design document, not production code.** It is not
  pasted into `client/` — the game's own renderer and scene system stay,
  and the mock's *functions* are ported into them.
- **Light is painted, not glowed** (B58). The mock-up draws its glows with
  radial gradients; the repo paints them. The port keeps the repo's rule.
- **Nothing outside the docs changes** in this bead. No theme, no map, no
  renderer, no test.

## Why this bead is first

Every other bead in this set — the comparison harness, the five new
palettes, the eleven-map remap, the per-level air, and the eleven level
beads themselves — reads the mock-up. Filing them against a stale design
of record would send eleven lanes off to build the wrong thing.
