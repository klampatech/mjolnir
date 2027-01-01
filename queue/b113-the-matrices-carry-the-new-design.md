# B113 — the matrices carry the new design

**Lane:** infra · **Tier:** 2 · **Depends on:** B102, B103, B118, B124, B112, B125, B126
**Scorecard:** `queue/scorecards/b113-the-matrices-carry-the-new-design-scorecard.md`
**Filed by:** Evo, 2026-12-30, from Kyle in Discord `#mjolnir`: *"do we have
all these new design updates in the definition of done notification as well?
I want to see it all in action when it's ready."*

## The gap

The bar is two generated reports and a list of beads:

- the **simulation conformance matrix** — every rule the spec claims,
  checked against the simulation;
- the **browser playtest matrix** — what a player actually sees, measured in
  a real browser;
- **every gameplay bead's scorecard closed.**

The twelve new beads (B101–B112) are in the bar's bead list, so the bar
WAITS for them. But **neither report carries any of them.** The
conformance matrix has no cell for the ground tilt or for the Warden; the
playtest matrix has no proposition for a mobile standing on a slope, for
the six level scenes, or for the satellite that strikes a hit and digs a
hole. So the bar could fire with those beads ticked while the evidence
proves nothing about them — and the notification Kyle reads would be
pointing at a game whose new work had never been measured.

**A ticked scorecard is a claim. The bar is the playtest.** That is the
whole rule this project has learned the expensive way (Kyle played a build
with five ticked scorecards and called it *"nearly completely broken"*).

## What must be true

1. **The conformance matrix carries the tilt's rule.** `scripts/conformance-report.mjs`
   gains cells for: the launch angle is `aim + slope` (and `180 − (aim +
   slope)` when the mobile faces the other way); the **aim clamp is the aim
   alone**, so the ground never changes the legal aim; and the mobile's drawn
   tilt is the same slope. Each cell is computed from the simulation and
   compared against `spec.md` §5 — the rows there carry `Prov: asm`, so a
   cell that contradicts them is a VIOLATION like any other.

2. **The conformance matrix carries the Warden's rule.** Cells for: the
   **trigger** (a projectile that lands on the terrain or on a player fires
   the beam at that point; a shot that leaves the map without hitting
   anything does not); the **level ladder** (the level rises with the damage
   the laser ITSELF has dealt, and the level sets the damage per hit); the
   **hole** (carved through the game's own `carveCrater`, digging down
   through the land above the impact point); and the **friendly fire** (the
   beam lands on the shooter's own team and on the shooter). Compared
   against `spec.md` §8.5.

3. **The browser playtest matrix carries the tilt IN ACTION.** A
   proposition measured in a **real browser**: a mobile standing on a slope
   is drawn tilted (the pixels say so, not the DOM), its shot leaves at the
   **tilted** angle, and the same shot at the same power reaches **further
   uphill** than the same shot on flat ground — measured from the **server's
   landing**, never from the drawing.

4. **The browser playtest matrix carries the Warden IN ACTION.** A
   proposition measured in a real browser: the satellite is in the battle, a
   hit fires the beam at the impact point, the beam digs a hole in the land,
   and the beam's damage lands on the **shooter's own team**.

5. **The six scenes are measured in the browser, one row each.** Each
   scene's own layers and colours are on the canvas, and the six rows are
   distinct from one another — a row that cannot tell the sunset dock from
   the neon dusk is a row that measured nothing.

6. **The browser playtest matrix carries the SHOOTING CONTROLS.** The
   playtest matrix gains propositions for: the power **charging** while the
   shot key is held and the **release** firing at the power the bar showed;
   a charge reaching a known power from a hold of a known length; and each
   of the **three shooting modes** doing what `spec.md` §4.1 says it does —
   Slice charges, Sniper centres on the grey slider mark and still charges,
   Dragshot follows the drag and fires on the release. Measured in a **real
   browser**, with the probe **charging** to a power rather than clicking
   one.

7. **The pinned counts move with the claim.** `tests/b50-playtest.test.mjs`
   and `scripts/playtest.sh`'s two hard-coded counts are updated in the same
   commit, **and an assertion is added for every new row** so the pin cannot
   drift back. A weakened pin is not a fix.

8. **A row the probe did not record is a FAIL, never a skip.** The same
   fail-closed rule the projectile row obeys.

9. **The gate is green.**

## Out of scope

- the tilt itself, the scenes themselves and the Warden itself — B102,
  B103, B104–B123, B124 and B112 own those. This bead only **measures**
  them.
- the notification's own text — B114 owns that.
- the look verdict per scene — the scene beads (B118–B123) own the
  screenshot and the verdict in `docs/playtest/screenshot-verdicts.md`.

## Note

A matrix row that says *"the mobile stands tilted on the slope"* and was
measured by a unit test is exactly the kind of row this project has learned
to distrust: the claim names a thing a player sees, so it is measured with
the thing a player uses — a real browser, real pixels, a real shot fired
from a real slope.