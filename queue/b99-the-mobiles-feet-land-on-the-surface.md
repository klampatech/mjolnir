# B99 — the mobile's feet land on the surface

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b99-the-mobiles-feet-land-on-the-surface-scorecard.md`
**Filed by:** Evo, 2026-12-29, while unblocking a red gate.

## The gap

**B89 moved the art into the pack's own coordinate space (1 pack unit = 1
px) and in doing so the mobiles started floating.**

- `shared/terrain.js`'s `surfaceYAtColumn` returns the surface row **minus
  `MOBILE_GROUND_OFFSET`** (12 px) — that is where a mobile is *placed*.
- The renderer now places the mobile by subtracting the pack's **ground
  anchor** (105, 128): `base = [m.x - 105, m.y - 128]`. The pack's ground
  line (y = 128) is the **bottom of the treads** — so the treads' bottom
  lands exactly on the placement's y, which is **12 px above the surface**.

Before B89 the renderer's anchor transform was derived from
`MOBILE_GROUND_OFFSET` (`anchorY = viewBoxHeight - (MOBILE_GROUND_OFFSET +
8) / MOBILE_RENDER_SCALE`) and the sprite's visible bottom extended past
the anchor, so the feet sat **within 8 px of the surface line**. Now they
sit **12 px above it** — a fifth of the mobile's height, and plainly
visible in the frame.

**B87's criterion 3 says:** *"`MOBILE_GROUND_OFFSET` is either used by the
renderer to place the sprite's feet on the surface, or it is removed and
the placement's `y` IS the surface row."* After B89 **neither branch
holds** — the renderer does not use the offset, and the placement's y is
not the surface row. B87's row 3 is reopened by this bead.

**Why it broke the gate:** `tests/b87-spawn-slots.test.mjs`'s B87.3
pinned the old mechanism (`command.scale === MOBILE_RENDER_SCALE`), so the
suite went red on `main` when B89 landed — and a red gate blocks every
lane's merge. The pin has been updated to the new mechanism (it now pins
**exactly where the feet land**, so the fix cannot drift silently), and
the fix itself is this bead.

## What must be true

1. **The mobile's feet are on the surface.** The pack's ground line — the
   bottom of the treads — lands on the terrain's surface row, not above
   it. Either the renderer adds `MOBILE_GROUND_OFFSET` back, or the
   simulation drops the offset and the placement's `y` IS the surface row.
   **The second is the cleaner one** — the placement's y is then simply the
   ground — but the first is the smaller change. **Either is acceptable;
   the pixels decide.**

2. **B87's criterion 3 is ticked again**, in this bead's PR, with the
   evidence — the scorecard row and the test's assertion both move.

3. **Nothing else moves.** The other five tests that pin the mobile's
   placement (B36's drop shadow, B45.5, B46.4, B58.4, B69.4's legible size
   and clearance, and the render-state purity test) stay **green and
   untweaked**. If the fix breaks one of them, the fix is wrong — not the
   test.

4. **The evidence is the pixels.** A committed screenshot of the live
   battle frame zoomed on a mobile, with the treads touching the terrain's
   surface line and the drop shadow behind it, plus the verdict recorded in
   `docs/playtest/screenshot-verdicts.md`.

5. **The gate is green.**

## Out of scope

- the mobility and barrel being drawn in the mobile's own colours
  (**B98** — same renderer, same area; the two beads do not overlap in
  code);
- the shot's path (B91) and the projectiles (B92);
- the level themes (B90) and the frame (B94).

## Note

Two beads touch `client/render/canvas2d.js` in the same region (B98's
draw passes, B99's placement). If they run at the same time, the second
one to merge re-bases and its own tests decide. The tests are the arbiter.
