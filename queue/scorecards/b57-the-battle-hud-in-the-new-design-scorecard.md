# B57 scorecard — the battle HUD in the new design

**Bead:** `queue/b57-the-battle-hud-in-the-new-design.md`
bead: B57
**Lane:** art · **Tier:** 2 · **Depends on:** B54, B45, B26, B47

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the frame is the design's: a screenshot shows the moon panel at (24,16) 220x90, the wind panel at (540,16) 200x90, the timer at (1100,16) 156x90, the turn order at (24,536) 250x166, the angle gauge at (286,536) 160x166 and the power panel at (458,536) 610x166 — the probe asserts each panel is visible, inside the canvas, and within 2 px |  |  |
| 2 | the old placement assertions are updated, not weakened: B45's probe and test assert the design's positions while every other assertion in them still holds, and the scorecard names the assertions that moved |  |  |
| 3 | every value is the server's: the wind, the delay cells, the HP, the turn order, the shot type, the items and the timer — and the existing proof that the client computes nothing durable still passes |  |  |
| 4 | the turn order carries the HP: each row shows the player's HP bar from the server's turnOrder, and a test asserts it changes when the server's HP changes |  |  |
| 5 | the angle gauge is an instrument: the clamp arc, the true-angle band and the needle, and the existing in-band versus out-of-band click proof still holds |  |  |
| 6 | the power panel is an instrument: the segmented bar reads the server's power, the shot type buttons carry the server's shot type, and the item buttons carry the server's items |  |  |
| 7 | the moon and the wind update between turns, and a test asserts both change when the server's turn changes |  |  |
| 8 | the chat line is the battle's chat: it carries the server's lines, and the chat still takes focus and Enter sends |  |  |
| 9 | the instruments use the design's colours, and no literal colour appears in `client/ui/*` |  |  |
| 10 | the design's motion: the aim arc's 1.6 s loop and the hover lift's 0.2 s, and nothing ambient competes with play |  |  |
| 11 | the layout holds at 1280x720 and 1920x1080, and the HUD never overlaps the mobiles or the scene's focal point |  |  |
| 12 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
