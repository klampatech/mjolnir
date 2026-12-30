# B98 scorecard — the legs, wheels, treads and barrel are drawn in the mobile's own colours

**Bead:** `queue/b98-the-legs-wheels-treads-and-barrel-are-drawn-in-the-mobiles-own-colours.md`
bead: B98
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the mobile draws its own legs, wheels, treads and barrel in their own fills — `fill.near` for the shapes, the character's signature accent for the bands — exactly as the roster sheet renders them |  |  |
| 2 | the drop shadow stays a hard-edged monochrome copy of the legs, wheels, treads, barrel and hull (never the accents, never the flash) in the level's shadow colour, offset +2.5 / −2.5 in screen space, behind the mobile, covering none of it |  |  |
| 3 | the barrel reads as a barrel: near-black with the slim signature-coloured band at the muzzle, aimed at the player's real aim, behind the hull, and it recoils 9 units on the shot |  |  |
| 4 | the wheels spin, the legs walk and the treads dash — visibly, in the mobile's own copy as well as the shadow's |  |  |
| 5 | a test asserts the mobile's own box contains the pack's near-black in the mobility and barrel regions (not only the shadow colour), and that the shadow colour appears only as a thin offset fringe |  |  |
| 6 | a committed screenshot of the live battle frame zoomed on a mobile, side by side with the same mobile from the roster sheet, matching — and the verdict recorded in `docs/playtest/screenshot-verdicts.md` in that file's format |  |  |
| 7 | the gate is green |  |  |

**Findings (measured, 2026-12-29):** in the committed battle frame's mobile
box (160 × 120 px) there are 1 511 pixels of the level's shadow gold
(`#FFD774`, the scene-tinted `#ffd978`) and **zero** pixels of the pack's
near-black `#140806` outside the hull — the gold is the shadow copy of the
treads and the barrel standing in for parts that are never drawn.
B89's rows 2, 4 and 11 are contradicted by its own screenshot.

**PR:** —
**Merge sha:** —
**Verdict:** —
