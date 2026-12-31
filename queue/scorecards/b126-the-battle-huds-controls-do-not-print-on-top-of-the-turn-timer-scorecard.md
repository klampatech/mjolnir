# B126 scorecard — the battle HUD's controls do not print on top of the turn timer

**Bead:** `queue/b126-the-battle-huds-controls-do-not-print-on-top-of-the-turn-timer.md`
bead: B126
**Lane:** art · **Depends on:** B116

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | no HUD text overlaps any other HUD text; the playtest matrix's P10 row is TRUE in a real browser at 1280×720 with an empty overlap list | FAIL | measured in a real browser on 2026-12-31: the `Spectate` button (x 1050→1130) overlaps the `0:20` turn timer (x 1112→1244) by 18 × 18 px; the matrix reports `overlapX: 18, overlapY: 18, area: 324` |
| 2 | the turn timer stays where the original put it — the panel is still at `left: 1100px, top: 16px, 156 × 90` and its readout still reads at x ≥ 1100 | FAIL | not yet addressed — the timer panel is at 1100/16 today, but no criterion has yet bound it against a move |
| 3 | the four toolbar controls stay reachable and legible, and the key hints (`H`, `Escape`, `T`) are still shown | FAIL | the toolbar is 370 px wide because B116's `<kbd>` badges (the `Escape` badge especially) widened the buttons; the fix must move the toolbar, not delete the hints |
| 4 | the fix is a layout fix, not a deletion: no control removed, no key hint removed, no HUD panel moved out of its region | FAIL | not yet addressed |
| 5 | the whole toolbar's bounding box lies clear of the timer panel's box, so a fix that only nudges the last button does not pass | FAIL | not yet addressed — the toolbar box (x 760→1130) already intersects the timer panel's box (x 1100→1256) |
| 6 | a test proves it in a real browser by measuring the boxes of the timer readout and each toolbar button | FAIL | no such test exists; the overlap is a rendered-geometry fact and cannot be asserted from source constants |
| 7 | the playtest report the evidence cites was regenerated against the fix's own commit — the report on `main` (measured at `a80e891`, before B116) is stale and its P10 TRUE is a measurement of a different build | FAIL | `docs/playtest/playtest-matrix.json` on `main` reports P10 TRUE on 57 pieces because `a80e891` had zero `key-hint` references in `client/ui/battle.js`; a fresh measurement at `main` gives 77 pieces and the overlap. `report_current()` already rejects the stale report |
