# B99 scorecard — the mobile's feet land on the surface

**Bead:** `queue/b99-the-mobiles-feet-land-on-the-surface.md`
bead: B99
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the pack's ground line — the bottom of the treads — lands on the terrain's surface row, not 12 px above it (either the renderer adds `MOBILE_GROUND_OFFSET` back, or the simulation drops it and the placement's y IS the surface row) | PASS | PASS — the preferred branch holds on main: `shared/terrain.js` no longer exports `MOBILE_GROUND_OFFSET`, `surfaceYAtColumn(heights, col)` returns `heights[col] * CELL_SIZE` (the surface row), and `client/render/canvas2d.js` draws each mobile at `base = [m.x - 105, m.y - 128]`, so the pack's ground line (bottom of the treads at anchor y=128) lands at `m.y` — the surface row. `tests/b99-mobiles-feet.test.mjs` B99.1 asserts it in node: all 16 `BY_TYPE_ID` anchors are `[105, 128]`, `MOBILE_GROUND_OFFSET` is absent, and for all 11 maps × 4 modes every placement's y is a row boundary equal to the surface row at the slot's lowest ground (solidity measured with `isSolid`, air above, solid at the foot cell) and the frame's mobile commands are drawn at `placement − groundAnchor`, so `command.at[1] + anchor[1] === footRow * CELL_SIZE`. B99.2 runs the fail-closed headless-Chromium `tests/browser/b99_probe.py` on a live two-client battle and measures both the geometry and the pixels: Bastion y=430, terrain surface 430, `footY=430`, gap 0; Sweep y=460, surface 460, `footY=460`, gap 0; near-black mobile pixels at the surface-line rows `surfaceY-1`/`surfaceY-2` = 135/138 px (Bastion) and 73/75 px (Sweep), with the terrain below solid near-black (96/87 px) and the drop shadow behind (362/434 px); zero console/page errors. A floating mobile would leave sky pixels at `surfaceY-1`/`surfaceY-2` and the probe fails. |
| 2 | B87's criterion 3 is ticked again in this PR with its evidence — the scorecard row and the test's assertion both move | PASS | PASS — B87 row 3 was re-closed on main by the logic lane's fix PR #244 (merge sha `8ae912080cd4ee32bfc9dd33de916d58aab5289a`, recorded in PR #247): `queue/scorecards/b87-the-spawn-slot-tables-y-is-stale-scorecard.md` row 3 now reads PASS — re-closed 2026-12-30 and quotes the exact evidence (`MOBILE_GROUND_OFFSET` removed, `surfaceYAtColumn` returns the surface row, renderer base lands the treads on it), and `tests/b87-spawn-slots.test.mjs` B87.3's assertion moved with it (`expectedAt[1] + art.groundAnchor[1] === footRow * CELL_SIZE`, plus `isSolid` checks and the removed export). This PR does not touch the logic-lane files; B99.1 independently re-proves the same placement for all 16 mobiles / 11 maps / 4 modes and B99.2 proves it on live pixels. |
| 3 | B36's drop-shadow test, B45.5, B46.4, B58.4, B69.4 and the render-state purity test stay green and untweaked — a test broken by the fix means the fix is wrong | PASS | PASS — `./scripts/gate.sh` runs the whole suite green (640/640) and this PR touches none of those test files: B36's drop-shadow test, B45.5, B46.4, B58.4, B69.4 and the render-state purity test all pass unchanged. The only renderer edit is a comment in `client/render/canvas2d.js` updating the stale B99 note to match the landed B87.3 placement; no draw math changed. |
| 4 | a committed screenshot of the live battle frame zoomed on a mobile, the treads touching the terrain's surface line with the drop shadow behind it — the verdict recorded in `docs/playtest/screenshot-verdicts.md` | PASS | PASS — `docs/playtest/b99-feet.png` (810 × 555 = the live 270 × 185 cell around Bastion at 3×) was captured by `tests/browser/b99_probe.py` from the live battle frame in headless Chromium and examined with the Read tool: Bastion's near-black treads with red signature marks sit directly on the terrain's light-edged surface line with no sky gap, the gold drop-shadow copy sits behind up-and-right, and the strata run below. The verdict is recorded in `docs/playtest/screenshot-verdicts.md` ("The mobile's feet land on the surface — added by B99, 2026-12-30"), and B99.4 asserts the committed crop and verdict exist. No human visual judgment is claimed. |
| 5 | the gate is green | PASS | PASS — `./scripts/gate.sh` GATE GREEN at the branch head: unit suite 640/640 pass / 0 fail (including `tests/b99-mobiles-feet.test.mjs` 4/4), table invariants 36/36, spec layout, every bead has a scorecard, watchdog drift, the law, tracked-script syntax. |

**Findings (measured, 2026-12-29):** the placement's y is the surface row
minus `MOBILE_GROUND_OFFSET` (12 px) and the renderer subtracts the pack's
ground anchor (105, 128) — so the treads' bottom lands on the placement's
y, 12 px above the surface. Before B89 the feet sat within 8 px of the
surface line. B87's row 3 is reopened: neither of its two branches holds.

**PR:** [#252](https://github.com/klampatech/mjolnir/pull/252)
**Merge sha:** 0e3ad6f4ce98025761955434e19e223f6e032777
**Verdict:** closed — criteria 1–5 PASS; gate green at the PR head; B87.3 re-closed on main by PR #244, B99 proves the live pixels and commits the zoomed crop.


## Decisions taken

- **B87.3's preferred branch had already landed on main via the logic lane
  (PR #244, 2026-12-30) before this art-lane bead was picked up.** The fix
  removed `MOBILE_GROUND_OFFSET` from `shared/terrain.js` so a placement's
  y IS the surface row; B99 therefore does not re-edit shared or server
  code. It verifies the placement for all 16 mobiles and all maps/modes,
  proves the live pixels, refreshes the stale B99 comment in
  `client/render/canvas2d.js`, and commits the zoomed evidence.
- **The stale renderer comment is updated, not the math.** `client/render/canvas2d.js`
  still had the B99 note saying a placement's y is the surface row MINUS
  the 12 px offset "until that lands"; the draw base already subtracts the
  pack's ground anchor (105, 128), which now lands the treads on the
  surface row. The comment is corrected; no behaviour changes.
- **The probe measures contact in pixels, not only in geometry.** It asserts
  `footY === placement.y === surfaceY`, then checks the rendered canvas at
  `surfaceY-1`/`surfaceY-2` over the mobile's footprint for near-black
  tread pixels (a 12 px floating mobile would leave sky there) and counts
  the theme's shadow colour in the cell. The vertical stack threshold is
  ≥1 (not ≥3) because Sweep's thin legs rise only 2 px from the line.
- **The crop is the first mobile's own pack cell plus the terrain below
  it, at 3×.** `b99_probe.py` crops 270×185 live pixels around Bastion
  (the first mobile), scaled 3× to 810×555, and writes `b99-feet.png`.
  No human visual judgment is claimed; the probe fails closed when
  Chromium cannot launch (B99.3 asserts it).
