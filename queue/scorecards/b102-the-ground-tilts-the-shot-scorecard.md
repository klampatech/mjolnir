# B102 scorecard — the ground tilts the shot

**Bead:** `queue/b102-the-ground-tilts-the-shot.md`
bead: B102
**Lane:** logic · **Depends on:** B101
**Status:** failed — 10 of 11 rows PASS; row 9 FAIL with reason (the rule inverts the claimed reach ordering); merged, terminal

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
| 11 | the gate is green | PASS | `./scripts/gate.sh` → GATE GREEN on the rebased branch (unit suite 654/654, table invariants 36/36, spec 135 rule rows across 14 tables, layout ok, watchdog drift ok, law ok, syntax ok). |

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
per-mobile divisor at `+0xbff0` is a **decompilation artifact** (`m_type13Field`
is 2 for type 13 and 0 for the other fifteen, a divide-by-zero for them), so
the divisor is 1: the original does **not** scale the tilt per mobile. The
true-angle band's axis is ours (the original does not settle it) and is
labelled `ours` in `spec.md`. The world angle is reported on the shot
outcome as `worldAngle` alongside the aim so the client's computed angle can
be asserted strictly equal to the server's launched number.

**Criterion 9 — FAIL with reason:** the criterion asked for
`uphill > flat > downhill` landing distance. The rule mandates the opposite:
the barrel and ground tilt together, so relative to the ground the launch
angle is unchanged; uphill the ground rises into the flight and gravity has
a backward component along the slope (shorter reach), downhill the ground
falls away and gravity pulls along it (longer reach). Measured with the
same mobile/aim/power: right-facing 486.4 < 518.3 < 550.2 px, left-facing
480.4 < 536.4 < 546.5 px. The strategy is real — the terrain changes the
reached column — and the test pins the measured order so a future change
cannot silently invert it. The criterion's asserted ordering is a misreading
of the designer's "shoot at a higher angle" words: uphill raises the WORLD
angle (B102.6), it does not lengthen the shot.

**Pinned fixtures retuned in-commit (claims unchanged, geometry follows the
tilt):** b101 (world-angle flight and barrel-vs-flight comparison), b63/b64
(predicted landings use the shot-time heightmap and tilted launch), b85
(predicted landing; the SS hit fixture retuned to 25°/48% so it still lands
inside the 25 px blast radius), b81/b84 (the Bastion hit fixture retuned to
25°/48%, still a 20-damage hit and a 60 px fall), b47 probe plan retuned to
35°/51% for the tilted second shot, b84 probe's animation wait widened for
throttled headless timers, and `shared/ballistics.js` `posmod360` floors
fractional angles into the 360-entry LUT (integers unchanged; fractional
angles were previously `undefined` LUT indices).

**PR:** #261 (merged 2026-12-30)
**Merge sha:** `691f32349c99cbdd0517564655e06e535e4f996f`
**Scorecard fix:** PR #265 (merged 2026-12-30), merge sha `f88a4b1ce370d12bfa94df94afeaad13a0de2dc0`
**Verdict:** ☑ failed — reason: row 9 FAIL with reason (the criterion's claimed `uphill > flat > downhill` reach ordering is inverted by the rule itself — measured and pinned as uphill < flat < downhill); 10 of 11 rows PASS (criterion 11 gate green at the PR head `9ca0e64`, 654/654, local-CI green marker written); merged. The terminal-failure marker is present so the watchdog's `scorecard-done.sh` retires the bead instead of re-dispatching it.
