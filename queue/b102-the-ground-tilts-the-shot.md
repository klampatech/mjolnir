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

**And the original did it.** Our own research already had it, traced from
the original's code — `docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md`
§2.3 (**[BINARY]**, a fact):

> Terrain incline is folded into the native launch angle: `θ = aim + slope`,
> or `180 − (aim + slope)` when the mobile faces the other way.

And now the function itself, from the decompilation:
**`GunBound-Decomp/src/battle/AlignMobileToTerrain.c` (0x0045ba50)**.

- It runs **once per physics tick** (from `SimulateMobileFrame`, from the
  mobile's own tick, and again from `RestorePlayerStateSnapshot` after a
  position restore) — so the alignment is recomputed as the ground
  changes, and a walk, a crater and a fall need no special case.
- It probes the ground at **three offset columns** around the mobile and
  derives the slope with `CalculateAngleFromDelta`, in **degrees**.
- It **mirrors the tilt by the mobile's facing flag** (+0x1c54): flag set →
  the tilt as it stands; flag clear → the tilt **negated and 180° added**.
  That branch *is* `θ = aim + slope` / `180 − (aim + slope)`.

**So the tilt is the original's rule and this bead implements it.** The
mock-up's formula is that rule written for screen coordinates. Only the
**measurement** is ours: the 25-unit sample either side and the ±0.8 rad
cap — the handoff says so itself: *"The 25-unit sample and 0.8 cap are
design picks, not values from the original."* The original's own three
probe offsets are not resolved in the port.

**One thing the original does that we do not yet:** it scales the angle by
a **per-mobile** value before writing it (the port names the divisor "the
per-mobile step"; the same offset is `m_type13Field` in the C++ header, 2
for type 13 and 0 for the others, so the divisor's meaning is **not
resolved**). That is the designer's *"strategy for … different angles and
characters"*. **This bead implements the shared tilt, not the per-mobile
scaling** — the divisor is unresolved, and an unresolved divisor is not a
rule to invent. It is recorded as such.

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

10. **The ground changes the world angle and the reach; it never changes
    the LEGAL aim.** The aim clamp and the true-angle band are the
    player's own frame — the angle of the barrel against the mobile, which
    stands on the ground — so the same aim is legal on a slope exactly
    as it is on flat ground, and a shot inside the true-angle band is
    still inside it. A test asserts that the clamp rejects the same aim
    on a slope as on flat ground, and that the true-angle test does not
    change with the ground.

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
- **The per-mobile scaling the original applies is NOT implemented here.**
  The original divides the slope angle by a per-mobile value whose
  meaning is unresolved; inventing a divisor would be inventing a rule.
  It is recorded as an open question, not silently dropped.
