# B132 — the mobile animates while it moves — legs, treads and wheels

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b132-the-mobile-animates-while-it-moves-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"Animated characters while moving (legs and treads / wheels) — Currently they skip forward or backward"*

## The gap

The walk cycle **exists** — `client/render/canvas2d.js` has `walkMobility()`,
`thighAngle()`, `shinAngle()`, `rotorAngle()` and `treadOffset(motionTime)`, and the
comment at `:439` says *"Legs, wheels and treads move only while the [mobile is
moving]"*.

⇒ **But nothing ever sets `moving`.** `client/app.js:583` reads
`moving: Boolean(override && override.moving === true)`, and `grep -rn 'moving: *true'
client/` finds **nothing**. The flag is never true, so the walk cycle never runs
and the mobile's body simply teleports from one server state to the next — exactly
"they skip forward or backward".

## The criteria

1. the mobile's `moving` flag is derived from its **actual displacement** between frames, not from an override object that nothing sets — the walk cycle runs whenever the mobile's x changes
2. the legs, treads and wheels **animate continuously while the mobile is moving** and are still when it is not (the cycle's phase advances with the distance travelled, so a short move shows a short stride)
3. the animation is proved by pixels, not by a flag: a browser probe moves a mobile and reads the rendered leg/tread/wheel pixels at two moments **while it is in motion**, and they differ
4. the walk animation is visible on every mobile class that has legs, treads or wheels — and the 16-silhouette roster is checked
5. *Reduce motion* still freezes the cycle
