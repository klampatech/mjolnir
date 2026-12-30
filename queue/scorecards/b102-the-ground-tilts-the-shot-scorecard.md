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
| 9 | the slope is STRATEGY: the landing distance on flat ground, on an uphill slope and on a downhill slope, for both facings — uphill > flat > downhill, for the same mobile, aim and power |  |  |
| 10 | the ground changes the world angle and the reach; the ORIGINAL'S clamp is the aim alone (`HandleFireInput.c:410-441`, no terrain term) — the clamp rejects the same aim on a slope as on flat ground; the true-angle band's axis is OURS and labelled `ours` |  |  |
| 11 | the gate is green |  |  |

**Findings (measured, 2026-12-30):** the repo has no tilt handling at all
— no tilt function in `shared/`, the server launches with the bare aim, and
the renderer draws the mobile upright on a sloping heightmap. **The rule is
the ORIGINAL's, and it is in our own reference doc**:
`docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md` §2.3
(**[BINARY]**): *"Terrain incline is folded into the native launch angle:
`θ = aim + slope`, or `180 − (aim + slope)` when the mobile faces the
other way."*

**Second pass over the decompilation (2026-12-30) — the rule read straight
out of the original's code**, at three sites:
`State11_InBattle_HandleFireInput.c:672-719` (all three shot types:
`iAngle = aim(+0x273c) + tilt(+0x1476)`, else `180 - tilt - aim`, then
`vx = power·cos(iAngle)`), `State11_InBattle_HandleMouseInput.c:842-897`,
and `AlignMobileToTerrain.c:292-330` (the absolute angle itself,
`+0x4d90 = aim(+0x4948) + tilt`, and `180 − (aim + tilt)` when the facing
cell +0x1c54 is 0). The shot spawner is handed that absolute angle
(`Mobile07_MainAction.c:100-110`). The model is drawn tilted by the same
slope and the aim indicator at the world angle (`RenderMobile.c:171-194`,
`State11_InBattle_Render.c:1655-1665`, `:1937-1948`). **The aim clamp is
applied to the aim alone** (`HandleFireInput.c:410-441`, no terrain term).
The alignment routine runs once per physics tick, probes the ground at the
mobile's column and ± half its width (a per-mobile span), and folds the
angle into (−90°, +90°] rather than clipping a magnitude.

**CORRECTION:** the divisor at `+0xbff0` is `m_type13Field` (2 for type 13,
0 for the other fifteen) — a divide-by-zero for fifteen of sixteen mobiles,
so it is a decompilation artifact and **the divisor is 1**. The original
does **not** scale the tilt per mobile; the earlier claim is corrected.

**STILL OPEN:** the true-angle band's axis (world, or the mobile's own) is
not recoverable — no impact-angle-vs-band comparison exists in the port — so
it is ours and labelled `ours`.

The designer's formula is that rule written in screen coordinates:
`s = atan2(surfaceY(x+25) − surfaceY(x−25), 50)` (clamped to ±0.8 rad) and
`worldTheta = (facingRight ? aim : 180 − aim) − degrees(s)`.

**Decisions taken:** the shared function speaks radians and the world
angle is built in degrees at one boundary; the tilt is subtracted from the
WORLD angle, never from the aim, so the aim clamp and the true-angle band
never see the ground; the 25-unit sample and the 0.8 rad cap are the
designer's picks and are labelled adaptations, not recovered values — the
RULE itself is the original's, and is cited as such. The original's
per-mobile scaling of the angle is **not** implemented: its divisor is
unresolved, and an unresolved divisor is not a rule to invent.

**PR:** —
**Merge sha:** —
**Verdict:** —
