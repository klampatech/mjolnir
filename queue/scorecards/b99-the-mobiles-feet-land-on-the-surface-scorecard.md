# B99 scorecard — the mobile's feet land on the surface

**Bead:** `queue/b99-the-mobiles-feet-land-on-the-surface.md`
bead: B99
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the pack's ground line — the bottom of the treads — lands on the terrain's surface row, not 12 px above it (either the renderer adds `MOBILE_GROUND_OFFSET` back, or the simulation drops it and the placement's y IS the surface row) |  |  |
| 2 | B87's criterion 3 is ticked again in this PR with its evidence — the scorecard row and the test's assertion both move |  |  |
| 3 | B36's drop-shadow test, B45.5, B46.4, B58.4, B69.4 and the render-state purity test stay green and untweaked — a test broken by the fix means the fix is wrong |  |  |
| 4 | a committed screenshot of the live battle frame zoomed on a mobile, the treads touching the terrain's surface line with the drop shadow behind it — the verdict recorded in `docs/playtest/screenshot-verdicts.md` |  |  |
| 5 | the gate is green |  |  |

**Findings (measured, 2026-12-29):** the placement's y is the surface row
minus `MOBILE_GROUND_OFFSET` (12 px) and the renderer subtracts the pack's
ground anchor (105, 128) — so the treads' bottom lands on the placement's
y, 12 px above the surface. Before B89 the feet sat within 8 px of the
surface line. B87's row 3 is reopened: neither of its two branches holds.

**PR:** —
**Merge sha:** —
**Verdict:** —
