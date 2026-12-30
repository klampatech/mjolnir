# B102 — the ground tilts the shot

**Lane:** logic · **Tier:** 2 · **Depends on:** B101
**Scorecard:** `queue/scorecards/b102-the-ground-tilts-the-shot-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §2).

## The gap

The designer's rule for every level: *"hull, legs, barrel and shadow rotate
with the ground under the mobile, measured 25 units each side and capped at
about 46°. Shot angle is the barrel angle plus the tilt toward the facing
direction. Recompute after every step and crater."*

**The repo has no tilt handling at all.** `shared/` has no tilt function,
`server/server.js` launches with the bare aim, and the renderer draws the
mobile upright on a sloping heightmap — so on every level the shell leaves
the barrel at an angle the ground does not support.

The design's formula (heights are ROW indices; multiply by `cellSize` = 10):

```
s = atan2(surfaceY(x+25) - surfaceY(x-25), 50)   // screen coords, y down; clamp to ±0.8 rad
worldTheta = (facingRight ? aim : 180 - aim) - degrees(s)
```

## This is the ORIGINAL's rule, not a design pick

The designer added, on 2026-12-30: *"the character models should be relative
to the angle the ground is they stand on. On flat ground for example, they
wouldn't be able to shoot at a higher angle as efficiently as someone on an
incline facing up hill. The original game did this as well, so we should
too, it also added strategy for the terrain for different angles and
characters."*

**And the original did it — and the rule is now read straight out of the
original's own code**, at three independent sites:

```
state_machine/State11_InBattle_HandleFireInput.c:672-719   (all three shot types)
  if (facing != 0)  iAngle = aim(+0x273c) + tilt(+0x1476);
  else               iAngle = 180 - tilt(+0x1476) - aim;
  vx = power * cos(iAngle);  vy = power * sin(iAngle)

state_machine/State11_InBattle_HandleMouseInput.c:842-897   (the same, a second record)
  iAngle = aim(+0x9cf0) + tilt(+0x51d8);   /   180 - tilt(+0x51d8) - aim

battle/AlignMobileToTerrain.c:292-330        (the absolute angle itself)
  +0x4d90 = aim(+0x4948) + tilt
  if (facing == 0):  +0x4d90 = 180 - (aim + tilt)
```

**So the launch angle is `θ = aim + slope`, or `180 − (aim + slope)` when
the mobile faces the other way** — the rule our own reference doc already
recorded as **[BINARY]**
(`docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md` §2.3).
**The shot spawner is handed that absolute angle**, not the raw aim:
`Mobile07_MainAction.c:100-110` passes `angle = +0x4d90` to
`SpawnPrimaryShot`.

**The model is drawn tilted by the same slope**, and the aim indicator at
the **world** angle: `RenderMobile.c:171-194` (the anchor is
`mobile + 18·(cos, sin)(90 − tilt(+0x62f8))`),
`State11_InBattle_Render.c:1655-1665` (`BuildSizedSpriteQuad(...,
rotation = −tilt(+0x62f8))`) and `:1937-1948` (`BuildRotatedBeamQuad(...,
angle = +0x4fb4)`).

**And the aim clamp is applied to the AIM ALONE** —
`State11_InBattle_HandleFireInput.c:410-441` compares the aim against the
per-type min/max (characterdata, the source of our
`tables/mobiles.json`) with **no terrain term in the comparison**. The legal
aim is the barrel's angle against the mobile, and the world angle may
legitimately leave the band. That is exactly what makes *"flat ground
cannot shoot as high as an incline facing uphill"* true.

**The alignment routine** —
`GunBound-Decomp/src/battle/AlignMobileToTerrain.c` (0x0045ba50):

- It runs **once per physics tick** (from `SimulateMobileFrame`, from the
  mobile's own tick, and again from `RestorePlayerStateSnapshot` after a
  position restore) — so the alignment is recomputed as the ground
  changes, and a walk, a crater and a fall need no special case.
- It probes the ground at **three columns: the mobile's own column and
  ± half the mobile's width** — the span is **per-mobile** — and derives
  the angle with `CalculateAngleFromDelta` (an atan2 lookup table) **in
  degrees**, folded into (−90°, +90°] by subtracting 360 when it exceeds
  270. There is **no magnitude clamp**.
- It **mirrors the tilt by the mobile's facing flag** (+0x1c54): flag set →
  the tilt as it stands; flag clear → the tilt **negated and 180° added**.

**So the tilt is the original's rule and this bead implements it.** The
mock-up's formula is that rule written for screen coordinates
(`worldTheta = (facingRight ? aim : 180 - aim) - degrees(s)`; the original
stores its tilt negated, so adding it is subtracting the screen-space
slope). Only the **measurement** is ours: the 25-unit sample either side
and the ±0.8 rad cap — the handoff says so itself: *"The 25-unit sample and
0.8 cap are design picks, not values from the original."* The original's
span is **half the mobile's width**, and it folds rather than clips.

**CORRECTION (2026-12-30, second pass over the decompilation).** An earlier
reading took the line `iVar3 = iVar3 / *(int *)(param_1 + 0xbff0)` as a
**per-mobile scale** on the tilt. It is not: `+0xbff0` is `m_type13Field`
(`src/cxx/Mobile.h:170`), set to **2** by the type-13 constructor and **0**
for the other fifteen types — the division would be a divide-by-zero for
fifteen of the sixteen mobiles. **It is a decompilation artifact; the
divisor is 1, and the original does NOT scale the tilt per mobile.** The
per-mobile difference the designer saw lives in the **sampling span** (half
the mobile's width) and in each mobile's own aim clamp and true-angle band.

**AND ONE THING THE ORIGINAL DOES NOT SETTLE.** The **true-angle band's**
axis — compared in world space, or in the mobile's own frame — is **not
recoverable**: no impact-angle-vs-band comparison exists anywhere in the
port. So the band's axis is **our decision** (`ours` in `spec.md`), not a
recovered rule. The aim clamp's frame IS the original's.

**A NOTE ON THE SPAN, for the designer — not a criterion.** The original's
span is the mobile's **own half-width**, so two mobiles of different sizes
on the same slope read the ground differently: that is where the original's
per-mobile character difference lives, and it is the answer to *"strategy
for … different angles and characters"*. **This bead keeps the mock-up's
fixed 25 units**, which is the design of record and is labelled ours. A
per-mobile span (the mobile's half-width in pixels) is available if the
designer wants the original's character difference; the way the three
heights are combined into the angle would still be ours either way,
because the original's combination is not recoverable.

## What must be true

1. **One shared, deterministic tilt function.** It samples the surface 25
   units either side of `x`, **interpolated** (so the tilt does not jump
   from one cell to the next), and returns the angle in radians, clamped
   to ±0.8 rad. It lives in `shared/` and takes the heightmap and `x` —
   nothing else. No clock, no random source, no renderer import.

2. **The world angle carries the tilt.**

   ```
   worldTheta = (facingRight ? aim : 180 - aim) - degrees(s)
   ```

   `worldTheta` may leave 0..180 — that is intended. The ballistics must
   accept it (`sinDeg` takes any degree) and **the rounding must be
   consistent on both ends of the wire**: the server's launch angle and the
   client's computed angle must be the same number, not two roundings of
   it.

3. **The server launches from the tilted muzzle.** The muzzle offset from
   the anchor is rotated by `s` before the anchor is added, so the shell
   leaves the barrel and not the tank's hull. The server's flight path is
   still the server's (B91).

4. **The client computes the same tilt from the same heightmap.** The
   client's launch point and launch angle equal the server's reported
   launch — asserted by a test that compares them, for both facings, on a
   sloping and a flat heightmap.

5. **Flat ground changes nothing.** On a flat heightmap the tilt is 0 and
   the launch angle equals the aim: B101's behaviour is preserved exactly,
   and the flat-ground case is a test, not an assumption.

6. **Uphill raises and downhill lowers the shot, for both facings.** On a
   synthetic slope the world angle is above the aim when the ground rises
   toward the facing direction, and below it when the ground falls away.

7. **The tilt follows the ground as it changes.** The tilt is a pure
   function of the current heightmap and `x`, so it is correct after a
   walk, after a crater and after a fall — and a test shows the tilt at a
   crater's edge changing when the crater is carved.

8. **Rear-facing mobiles use the same formula.** An aim inside 130..170
   from a rear-facing mobile tilts exactly like any other aim.

9. **The slope is STRATEGY, and the test measures the reach.** The
   designer's words: *"on flat ground for example, they wouldn't be able
   to shoot at a higher angle as efficiently as someone on an incline
   facing up hill … it also added strategy for the terrain for different
   angles and characters."* So the consequence is not only an angle — it
   is **range**: the same mobile, the same aim and the same power lands
   **further** when it faces uphill and **shorter** when it faces
   downhill. A test measures the landing distance on flat ground, on an
   uphill slope and on a downhill slope, for both facings, and asserts
   uphill > flat > downhill.

10. **The ground changes the world angle and the reach; the ORIGINAL'S
    clamp is the aim alone.** The aim clamp is the player's own frame —
    the barrel's angle against the mobile, which stands on the ground —
    so the same aim is legal on a slope exactly as it is on flat ground.
    (The original's own clamp comparison carries no terrain term:
    `State11_InBattle_HandleFireInput.c:410-441`.) A test asserts that the
    clamp rejects the same aim on a slope as on flat ground. **The
    true-angle band's axis is NOT settled by the original** — no
    impact-angle-vs-band comparison exists in the port — so ours is a
    decision: the band is compared in the mobile's own frame, and it is
    labelled `ours` in `spec.md`, never claimed as the original's.

11. **The gate is green.**

## Out of scope

- **drawing** the tilt (B103 — the art lane, `client/render/`);
- the Warden's rules (B112);
- changing the aim clamp bands or the true-angle band;
- any change to the ballistics' constants, the power scale or the wind.

## Decisions taken

- The tilt is **radians** in the shared function and **degrees** only at
  the boundary where the world angle is built — one conversion, one place.
- The tilt is subtracted from the world angle, not from the aim: the aim
  clamp and the true-angle band are the player's frame and must not see
  the ground.
- The 25-unit sample and the 0.8 rad cap are the designer's picks, taken
  as given. They are labelled as adaptations, not as values recovered from
  the original.
- **The rule itself is the original's** (`θ = aim + slope`, or
  `180 − (aim + slope)` when the mobile faces the other way) and is cited
  as such — `spec.md` §5, `Prov: asm`.
- **The per-mobile divisor is a DECOMPILATION ARTIFACT, and is treated as
  1.** `+0xbff0` is `m_type13Field` — 2 for the type-13 constructor, 0 for
  the other fifteen types — so the division would be a divide-by-zero for
  fifteen of sixteen mobiles. The original does **not** scale the tilt per
  mobile. The earlier claim that it did is corrected in the brief.
- **The true-angle band's axis is ours, not the original's.** The original
  does not settle it, so `spec.md` labels it `ours` and the lane must not
  dress it up as a recovered rule.
- **The 25-unit span is ours; the original's span is half the mobile's
  width**, and the original folds the angle into (−90°, +90°] rather than
  clipping a magnitude. Ours is a fixed span and a ±0.8 rad cap — both
  labelled adaptations.
