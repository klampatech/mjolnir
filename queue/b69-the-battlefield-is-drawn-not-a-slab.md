# B69 — the battlefield is drawn, not a slab

**Lane:** art · **Tier:** 2 · **Depends on:** B58, B68
**Scorecard:** `queue/scorecards/b69-the-battlefield-is-drawn-not-a-slab-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

The live battle frame is a flat brown rectangle from the horizon to the
bottom of the screen.

Measured on 2026-12-29 in the running game at 1280x720: the sky layers (the
dusk gradient, the sun, the palm, the ship, the satellite) render above the
horizon, and below the horizon there is **one flat brown fill** with a
straight top edge and nothing in it — no surface line, no depth, no second
layer, no texture, no rim. The two mobiles are **small pink smudges** roughly
20 px tall at the horizon, barely distinguishable from the ground.

`docs/style-bible.md` says silhouette first, light is painted, slow and cozy.
The scene bead (B58) built the sky. The ground was never drawn.

## What must be true

1. the ground is drawn as a LANDSCAPE: a surface line that follows the terrain's own height profile, not a straight horizontal edge
2. the ground has at least two depth layers (a surface and a body behind or below it), so the eye reads distance rather than a slab
3. the ground's palette comes from `art/palette.json` and the style bible's rules — no new colours outside the frozen palette
4. each mobile is drawn at a legible size and clearly separated from the ground behind it — state the minimum height in pixels and hold to it
5. the mobiles keep the rim-light treatment (the warm rim on the side facing the sun) and read as silhouettes against the sky
6. a crater carved in the terrain is VISIBLE in the drawn ground — the drawn surface follows the carved profile
7. a screenshot of the live battle shows a landscape and not a slab, and the surface line visibly follows the terrain profile
8. the gate is green

## Out of scope

the terrain's NUMBERS (how it is generated) — that is the logic lane's bead.
