# B103 — the mobile tilts with the ground

**Lane:** art · **Tier:** 2 · **Depends on:** B99, B102
**Scorecard:** `queue/scorecards/b103-the-mobile-tilts-with-the-ground-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §2).

## The gap

The designer's rule: *"hull, legs, barrel and shadow rotate with the ground
under the mobile, measured 25 units each side and capped at about 46°.
Recompute after every step and crater."*

**The renderer draws every mobile upright.** The battle frame shows a
tank standing square on a hillside while the shell leaves it at an angle
(B102 puts the angle into the physics). The mockup rotates the whole
mobile — hull, mobility, barrel, accents — about the ground anchor, and
the ground's tilt is what the shell follows.

**B99 owns the feet.** The pack's ground line (the bottom of the treads)
must land on the surface row before anything rotates around it: the tilt
rotates **about the pack's ground anchor** (105, 128), so a 12 px gap
would swing the feet visibly off the ground. B99 is therefore a
dependency, not a nicety.

**The original did this too.** The designer's point (2026-12-30): *"the
character models should be relative to the angle the ground is they stand
on … The original game did this as well, so we should too."* And it did —
the original's client has a function named for it:
`GunBound-Decomp/src/battle/AlignMobileToTerrain.c` (0x0045ba50) aligns a
mobile to the terrain **once per physics tick**, probing the ground at the
mobile's column and ± half its width, and **mirrors the result by the
mobile's facing flag** (+0x1c54) — negated and +180° when the flag is
clear. The rule it produces is the one our own reference doc records as
**[BINARY]**: `θ = aim + slope`, or `180 − (aim + slope)` when the mobile
faces the other way (`gunbound-original-mechanics.md` §2.3, `spec.md` §5).

**And the original DRAWS the tilt the same way.** The mobile's sprite is
rotated by the same slope, and the aim indicator is drawn at the **world**
angle — not the mobile's:

```
battle/RenderMobile.c:171-194                       anchor = mobile + 18·(cos, sin)(90 − tilt(+0x62f8))
state_machine/State11_InBattle_Render.c:1655-1665   BuildSizedSpriteQuad(..., rotation = −tilt(+0x62f8))
state_machine/State11_InBattle_Render.c:1937-1948   BuildRotatedBeamQuad(..., angle = +0x4fb4)   ← the world angle
```

So this bead reproduces the original's own drawing, not a look we invented:
the rig rotates about its ground anchor by the tilt, and the aim indicator
— the thing that shows the player where the barrel points — is drawn at
the angle the shot will actually leave at.

So this bead draws the **original's** rule, from the **same shared
function** the server launches with.

## What must be true

1. **The mobile is drawn rotated by the ground's tilt.** The whole rig —
   the mobility, the barrel and the body — turns about the pack's ground
   anchor by the tilt from the shared function (B102). The client reads
   the SAME shared tilt from the SAME heightmap the server used; it does
   not compute a second answer. **This is the original's rule**
   (`AlignMobileToTerrain`; `spec.md` §5, `Prov: asm`), not a drawing
   trick layered on top of the physics — and the original drew it the same
   way: the sprite rotated by the negated tilt cell (+0x62f8), the aim
   indicator at the world angle (+0x4fb4)
   (`State11_InBattle_Render.c:1655-1665`, `:1937-1948`).

2. **The drop shadow offset stays up and right on screen.** The shadow
   copy is offset by the theme's `shadowOffset` (2.5, −2.5) in **screen**
   space — applied before the rotation, so it never mirrors with the
   character and never tilts with it. The shadow copy is still the theme's
   shadow colour.

3. **The barrel keeps the player's aim.** The barrel's own angle is the
   aim in the player's frame (B101); the mobile's rotation and the barrel's
   aim compose, so the drawn barrel's world angle is exactly the world
   angle the server launched with. A test compares the renderer's drawn
   barrel angle with the server's reported launch angle — they must be the
   same number, for both facings, on a slope.

4. **All sixteen mobiles tilt.** The mockup shows four (Bastion, Wyrm,
   Marshal, Hoarfrost); the game has sixteen. The test covers every
   mobile in the roster, not a sample.

5. **The tilt is recomputed as the ground changes.** The tilt is a pure
   function of the current heightmap and the mobile's x, so it is correct
   after a walk, after a crater and after a fall. A test moves a mobile,
   carves a crater beside it, and shows the drawn rotation changing.

6. **The feet stay on the surface.** With B99 landed, the pack's ground
   line still lands on the terrain's surface row on a **slope** — the
   rotation is about the anchor, so the feet follow the ground rather than
   lifting off it. A test asserts the feet's contact point on a sloped
   heightmap.

7. **The gate is green**, and the tests B36 (the drop shadow), B45.5,
   B46.4, B58.4, B69.4 and B89's placement stay green and untweaked — a
   test broken by this bead means the bead is wrong, not the test.

## Out of scope

- the tilt's **physics** (B102 — the shared function and the server);
- the level scenes (B104–B123);
- the mobile's draw scale (the game's scale stands — see the design note
  §5);
- the legs, wheels, treads and barrel in the mobile's own colours (B98).

## Decisions taken

- The renderer rotates the **whole rig** about the pack's ground anchor
  (105, 128) and the barrel's aim composes with it. There is no second
  "visual only" tilt: one number, from the shared function.
- The drop shadow's offset stays in screen space. The mockup applies it
  before the rotation, and the pack's `shadowOffset` is defined in screen
  space too.
