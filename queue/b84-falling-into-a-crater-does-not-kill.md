# B84 — falling into a crater does not kill

**Lane:** logic · **Tier:** 2 · **Depends on:** B51, B68
**Scorecard:** `queue/scorecards/b84-falling-into-a-crater-does-not-kill-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**A mobile whose ground is blown away neither falls nor dies.**

The spec's §10 row 6 says a mobile that falls into the water **dies
outright** — there is no fall-damage number in the original, only an instant
dead state. Ours has a linear fall damage in `shared/damage.js` (110 is
safe, 0.25 per unit) and **nothing wires it to terrain destruction**: there
is no code path from a crater being carved to a mobile being dropped.

So a shell that drops a mobile into a hole leaves it standing in mid-air.
With B68's real terrain now in play, this is the difference between a
landscape that fights back and a landscape that swallows shells.

## What must be true

1. when a blast removes the ground under a mobile, the mobile FALLS
2. a mobile that falls into the water (or out of the world) DIES outright, per the spec's §10 row 6 — the instant dead state, not a damage number
3. the death is reported to BOTH clients and the mobile is removed from the turn order
4. the fall is animated in the frame the player is watching
5. a test blasts the ground under a mobile and asserts it fell, died, and that the death reached both clients
6. the gate is green

## Out of scope

the terrain's SHAPE — B68 owns that; this is what happens when it is destroyed.
