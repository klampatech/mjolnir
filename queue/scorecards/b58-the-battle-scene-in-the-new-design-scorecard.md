# B58 scorecard — the battle scene in the new design

**Bead:** `queue/b58-the-battle-scene-in-the-new-design.md`
bead: B58
**Lane:** art · **Tier:** 2 · **Depends on:** B54, B24, B34, B35, B36, B46

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the sky is the design's: a live screenshot shows the sunset — the sky separated by value and by atmosphere, the sun a lit disc on the horizon, and the warm side of the frame warmer than the cool side; the old five-flat-bands sky is gone |  |  |
| 2 | the stage has a place in it: the scene shows a horizon, ground or water and at least three parallax layers that move with the camera, and B24's parallax offsets still scale with the camera |  |  |
| 3 | the palm sways on 7 s, the ship bobs on 6 s, the water glints on 5 s and the fireflies drift on 8 s — a test asserts each loop is registered with the design's duration, and Reduce motion stops all of them |  |  |
| 4 | the mobiles carry the rim on the sunset side: the gold #ffd56a copy sits behind the black shape, offset about 3% toward the light, hard edge, no blur, mirrored when the character faces the other way — a live probe asserts the rim pixels sit on the sunlit side |  |  |
| 5 | the mobiles bob on 2.8 s and the satellite hovers on 4 s, and the satellite's beam is a 4 s loop |  |  |
| 6 | the trajectory reads: the shot's arc is drawn with dashes flowing along it, the dashes animate, and the arc is the server's |  |  |
| 7 | light is painted, not glowed: a screenshot shows hard-edged rims and no soft glow or spotlight blob, and the old glow and shadowBlur washes are gone |  |  |
| 8 | the scene's ink is the design's: #14181d, #eef3f6, #08222b and #7ee7ff are palette tokens, and no literal colour appears in `client/render/` or `client/ui/` |  |  |
| 9 | the stage is per level: two stages render differently, and the stage's sky and scenery come from the level's data |  |  |
| 10 | the frame still reads: B45's `overlaps` assertion still passes and the scene's focal point is never hidden behind an instrument |  |  |
| 11 | the layout holds at 1280x720 and 1920x1080 |  |  |
| 12 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
