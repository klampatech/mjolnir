# B102 scorecard — the ground tilts the shot

**Bead:** `queue/b102-the-ground-tilts-the-shot.md`
bead: B102
**Lane:** logic · **Depends on:** B101

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | one shared, deterministic tilt function: the surface sampled 25 units either side of x, interpolated, in radians, clamped to ±0.8 — no clock, no random source, no renderer import |  |  |
| 2 | the world angle = (facingRight ? aim : 180 − aim) − degrees(tilt); it may leave 0..180; the ballistics accept it |  |  |
| 3 | the server launches from the TILTED muzzle (the muzzle offset rotated by the tilt before the anchor is added) |  |  |
| 4 | the client's launch point and launch angle EQUAL the server's reported launch — for both facings, on a slope and on flat ground |  |  |
| 5 | on flat ground the tilt is 0 and the launch angle equals the aim (B101's behaviour is preserved exactly) |  |  |
| 6 | uphill raises and downhill lowers the shot, for both facings |  |  |
| 7 | the tilt follows the ground: a test shows the tilt at a crater's edge changing when the crater is carved |  |  |
| 8 | a rear-facing mobile (aim 130..170) tilts by the same formula |  |  |
| 9 | the gate is green |  |  |

**Findings (measured, 2026-12-30):** the repo has no tilt handling at all
— no tilt function in `shared/`, the server launches with the bare aim, and
the renderer draws the mobile upright on a sloping heightmap. The design's
formula is `s = atan2(surfaceY(x+25) − surfaceY(x−25), 50)` (screen
coordinates, y down, clamped to ±0.8 rad) and `worldTheta = (facingRight ?
aim : 180 − aim) − degrees(s)`.

**Decisions taken:** the shared function speaks radians and the world
angle is built in degrees at one boundary; the tilt is subtracted from the
WORLD angle, never from the aim, so the aim clamp and the true-angle band
never see the ground; the 25-unit sample and the 0.8 rad cap are the
designer's picks and are labelled adaptations, not recovered values.

**PR:** —
**Merge sha:** —
**Verdict:** —
