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

## What must be true

1. **The mobile is drawn rotated by the ground's tilt.** The whole rig —
   the mobility, the barrel and the body — turns about the pack's ground
   anchor by the tilt from the shared function (B102). The client reads
   the SAME shared tilt from the SAME heightmap the server used; it does
   not compute a second answer.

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
- the level scenes (B104–B110);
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
