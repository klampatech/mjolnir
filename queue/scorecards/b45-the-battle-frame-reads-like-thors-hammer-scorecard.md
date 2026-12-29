# B45 scorecard — the battle frame reads like Thor's Hammer

**Bead:** `queue/b45-the-battle-frame-reads-like-thors-hammer.md`
**Lane:** art

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene has depth: a live screenshot shows the sky separated by value and atmosphere, the terrain's own silhouette, and a parallax layer | | |
| 2 | the mobiles are the mobiles: a live screenshot shows the near-black bodies, the accent as a detail of the model, and the key-light rim | | |
| 3 | the HUD is an instrument: a live screenshot shows the tank panel (portrait, HP, delay cells, item slots), the wind dial, the turn order and the aim gauges | | |
| 4 | the aim gauges are instruments: a screenshot shows the angle arc with the true-angle band marked and the power bar, and a test asserts an in-band click differs from an out-of-band one | | |
| 5 | the HUD reads the server: every value is the server's verbatim, and the client computes nothing durable | | |
| 6 | the title screen and the battle frame share one art direction (the same `art/src/title-art.js` composition) | | |
| 7 | a real browser plays a shot and captures the frame, with zero console errors | | |
| 8 | `./scripts/gate.sh` is green | | |

**The gap being closed, measured:** the battle frame renders the sky as
five flat bands with a hard ground seam, the mobiles as grey blobs, and
the HUD as a debug stack in the top-left corner — while the title screen
already has the layered, lit composition Kyle wants.
