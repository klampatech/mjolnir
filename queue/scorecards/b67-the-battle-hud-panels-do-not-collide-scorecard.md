# B67 scorecard — the battle HUD's panels do not collide

**Bead:** `queue/b67-the-battle-hud-panels-do-not-collide.md`
bead: B67
**Lane:** art · **Depends on:** B57
**Filed by:** Evo, after looking at the live frame the B58 probe captures.

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | no two pieces of text in the HUD overlap: a test computes every text rect in every HUD panel and asserts the pairwise overlap list is empty - the check B65 does for the ready room, applied to the battle HUD |  |  |
| 2 | every HUD text rect is inside its own panel and fully readable, with nothing clipped and nothing under another element |  |  |
| 3 | the power panel reads: the `Power` heading, the `Items` heading, the segmented bar, the scale (`0 - 100 - 200 - 300 - 400`), the shot buttons, the item buttons, `Skip` and `Fire` are all legible and in the design's order, and the scale's labels do not touch |  |  |
| 4 | the wind panel reads: `Wind 5`, `Blowing east`, the force bar and the direction are legible, and the dial does not sit on the text |  |  |
| 5 | the chat line shows the server's last line, or a legible placeholder - never a lone dash in an empty box |  |  |
| 6 | a screenshot of the live battle shows the fixed frame, and the HUD's panels still sit on the design's boxes (B57's positions do not move) |  |  |
| 7 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
