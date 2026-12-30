# B101 — the shot leaves the way the barrel points

**Lane:** logic · **Tier:** 1 · **Depends on:** —
**Scorecard:** `queue/scorecards/b101-the-shot-leaves-the-way-the-barrel-points-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md`).

## The gap — reproduced, not reported

**A right-side player's shot flies the wrong way.** The designer's handoff
flagged it; it reproduces against `main` today.

The aim angle a player sends is in the **player's own frame**: 0° is
straight ahead along the mobile's facing, 90° is straight up, 180° is
straight back. That is what makes the rear-facing band (130..170) mean
"behind the mobile", and it is what the art already implements —
`art/src/mobiles/rig.js` `aimToSvg(angle)` = `(360 - angle) % 360` turns
the aim into the pack's local barrel direction, and `muzzlePoint()` mirrors
that local direction when the mobile faces left.

The **ballistics** read the same angle in the **world** frame:
`shared/ballistics.js` `launchVelocity(theta, power)` computes
`sx = trunc(sinDeg(theta + 90) * power)`, so θ = 0 flies **+x (right)**,
θ = 90 flies up, θ = 180 flies **−x (left)**.

**`server/server.js` `resolveShot()` mirrors the muzzle for a left-facing
mobile and then passes `message.angle` to `createProjectile()` unchanged.**
So the shell leaves the barrel and flies the other way.

Measured on `main` at `61a73f9` (reproduced by the probe below, not
inferred):

```
player c1  side=left  faces=right  x=249  aim 33°  launch x 318.3  landing x 1162.1  → travelled RIGHT  (correct)
player c2  side=right faces=left   x=898  aim 33°  launch x 828.7  landing x 1294.4  → travelled RIGHT  *** WRONG WAY ***
```

The muzzle is correctly mirrored (828.7 is to the **left** of the mobile at
898); the shell is not. The shot also leaves the world out of bounds on
the wrong side.

## What must be true

1. **One shared place decides the world angle.** A single exported
   function — the aim and the facing in, the world angle out — used by the
   server, the renderer and anything else that needs it. It lives in
   `shared/` (the module is the game's only authority on the mapping), and
   it is the SAME function on both ends of the wire.

   ```
   worldAngleFor(aim, facingRight) = facingRight ? aim : 180 - aim
   ```

   The aim clamp and the true-angle band still apply to **the aim**, never
   to the world angle. The 3° quantiser (`shared/aim.js` `quantiseAngle`)
   still applies to the aim.

2. **The server launches with the world angle.** `resolveShot()` passes
   the world angle to `createProjectile()`; the aim stays on the wire
   event as the aim.

3. **The shot goes the way the barrel points.** For every one of the
   sixteen mobiles, at three aims (the clamp's min, mid and max), on both
   sides: the launch velocity's x sign matches the facing. A shot from a
   left-facing mobile travels to the left; from a right-facing mobile, to
   the right.

4. **The rear-facing band still means "behind".** An aim inside 130..170
   launches with the x sign opposite to the facing — for **both** facings,
   and for the rear-facing mobiles themselves (the 130..170 band is theirs,
   `shared/aim.js` `isRearFacing`).

5. **The drawn barrel and the flying shell agree.** The renderer draws the
   barrel in the player's own frame (unchanged — it is already right); a
   test asserts that the first segment of the **server's** flight path
   points the same way as the drawn barrel, for both facings. The client
   computes nothing about the direction: the path is the server's (B91).

6. **The test fails when the fix is absent.** The assertion is a property
   of the flight (the x sign of the launch velocity, the side of the
   landing), never a snapshot of the current numbers.

7. **The gate is green.**

## The probe that reproduces it

The failure is mechanical, so the reproduction is a test, not a paragraph.
A failing test is the first commit of this bead, and it must fail for the
reason above before the fix lands.

## Out of scope

- the **ground tilt** (B102) — it changes the world angle too, and it
  lands on top of this one;
- the aim clamp bands themselves, the true-angle band and the false-angle
  penalty (B12, closed);
- the Warden's rules (B112);
- anything about the shot's power, the wind or the delay economy.

## Decisions taken

- The fix is a **shared function**, not a server-side branch: the renderer
  and the server must not be able to disagree about which way a shot goes,
  and the renderer's own barrel maths already reads the aim in the
  player's frame.
- The aim on the wire stays the aim. Nothing about the protocol changes,
  so no client needs a new build to be correct.
