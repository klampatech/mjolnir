# B77 — the aim control is playable

**Lane:** art · **Tier:** 2 · **Depends on:** B57
**Scorecard:** `queue/scorecards/b77-the-aim-control-is-playable-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

The aim control is a sliver in the corner of the frame.

Measured on 2026-12-29 in the live battle frame at 1280x720: the angle track
`[data-role="clamp-track"]` is **124 x 72 pixels**, the power track
`[data-role="power-track"]` is **580 x 18 pixels**, and the angle readout is
a **136 x 30** span. The whole aim interaction lives in a 124-pixel-wide
box in the bottom-left corner, which is also where the angle gauge's 45°
arc is drawn. The aim widget even sets **`data-degenerate="true"` on
itself**.

Aiming is the game. One degree of accuracy is the difference between a hit
and a crater in the wrong place, and it is being done with a 124-pixel track
whose usable range for most mobiles is 30-40 degrees — about **three pixels
per degree**. The power track is 18 pixels tall.

## What must be true

1. the angle track is at least 320 pixels wide, so a mobile with a 40-degree range has at least 8 pixels per degree — state the number and the reasoning
2. the power track is at least 28 pixels tall, so it can be grabbed with a finger as well as a mouse
3. the angle readout shows the angle in degrees AND the mobile's current clamp range, so the player can see what is allowed
4. the aim widget does not report itself as `data-degenerate`
5. the angle and the power can be set by keyboard as well as by pointer
6. the aim controls do not overlap the turn-order panel, the roster or the scene
7. a test measures the rendered boxes of the angle track, the power track and the readout and asserts the minimums
8. the gate is green

## Out of scope

the aim RULES (the clamp and the band) — those are right.
