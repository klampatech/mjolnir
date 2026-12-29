# B75 — a shot that leaves the map carves no crater

**Lane:** logic · **Tier:** 2 · **Depends on:** B43, B51
**Scorecard:** `queue/scorecards/b75-a-shot-that-leaves-the-map-carves-no-crater-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

A shot that flies off the map **carves a crater in mid-air at the world
edge**.

Measured on 2026-12-29 in a live match: a shot at angle 50, power 70 from
x=249 recorded its landing at `x: 1282.88, y: 331.55, col: 127, row: 33` —
**col 127 is the last column of the world** and **row 33 is seven rows above
the ground (row 40)** — and carved a crater there, `radius: 4`, in thin air.

A shot that leaves the battlefield is a miss. It should not touch the world
on its way out, and it must not leave a hole in the sky.

## What must be true

1. a shot whose trajectory leaves the world's bounds records NO crater and NO damage
2. a shot that lands INSIDE the bounds carves its crater at the surface it actually hit
3. the landing point of a shot that left the map is still recorded, but it is recorded as OUT OF BOUNDS, not as a landing on terrain
4. a test fires a shot that is guaranteed to leave the map and asserts there is no crater and no damage
5. the gate is green

## Out of scope

the shot's FLIGHT — that works.
