# B46 scorecard — the-scene-comes-alive

**Bead:** `queue/b46-the-scene-comes-alive.md`
**Lane:** art

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the frame has depth: a live screenshot shows at least four layers separated by value and atmosphere | | |
| 2 | the parallax moves: a test pans the camera and asserts the layers move by different amounts, and the median frame time is under 33 ms over 60 frames | | |
| 3 | the haze is real: a test samples the far and near layers and asserts the far layer's contrast against the sky is lower | | |
| 4 | the key light is consistent: a test asserts the rim is on the same side as the sun, on every map | | |
| 5 | the frame is alive but calm: two frames a second apart differ, and by little | | |
| 6 | the palette did not grow: art/palette.json still holds exactly its fifteen tokens | | |
| 7 | the title screen and the battle frame share one art direction (art/src/title-art.js) | | |
| 8 | a real browser plays a shot and captures the frame, with zero console errors | | |
| 9 | the gate is green | | |

**The gap being closed, measured:** the battle scene renders the sky as flat bands with a hard ground seam, and the depth comes from nothing: no parallax, no haze, no motion.
