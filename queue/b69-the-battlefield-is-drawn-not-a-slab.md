# B69 — the battlefield is drawn, not a slab

**Lane:** art · **Tier:** 2 · **Depends on:** B58, B68
**Scorecard:** `queue/scorecards/b69-the-battlefield-is-drawn-not-a-slab-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

**The ground is a flat black fill.**

B68 generated the terrain, so the battlefield's SHAPE is real now: rolling
ridges, a valley, a plateau, a horizon of layered hills. But the live frame
after B68 landed still has the lower 40% of the screen as **one flat black
silhouette** with a thin orange rim along the top edge. Nothing is inside
it: no body, no material, no second layer, no depth cue, no texture.

The style bible says *silhouette first, light is painted*. A silhouette is
the SHAPE of a thing against the light; it is not a black rectangle. The
ground reads as a hole cut out of the picture.

And the mobiles on it are pink specks (B88).
## What must be true

1. the ground is drawn as a LANDSCAPE with a BODY, not a flat black fill: the silhouette is the shape of the ground against the sky, and there is a second, deeper layer behind or below it so the eye reads distance
2. the drawn silhouette follows the terrain's own height profile column by column — the rim is the surface, and the body below it is the ground
3. the ground's palette comes from `art/palette.json` and the style bible's rules — no new colours outside the frozen palette
4. the ground carries a MATERIAL — a texture, a strata line, a warm bounce at the surface — so a wide area of it does not read as a hole
5. a crater carved in the terrain is VISIBLE in the drawn ground: the drawn silhouette follows the carved profile
6. the horizon (the far ridges) is a separate, paler layer from the near ground, so the two read apart
7. a screenshot of the live battle shows a landscape with depth, and the ground is not a flat black rectangle
8. the gate is green

## Out of scope

the terrain's NUMBERS (how it is generated) — that is the logic lane's bead.
