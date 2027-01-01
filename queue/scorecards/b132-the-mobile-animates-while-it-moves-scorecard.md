# B132 scorecard — the mobile animates while it moves — legs, treads and wheels

**Bead:** `queue/b132-the-mobile-animates-while-it-moves.md`
bead: B132

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the mobile's `moving` flag is derived from its **actual displacement** between frames, not from an override object that nothing sets — the walk cycle runs whenever the mobile's x changes | FAIL | not yet implemented |
| 2 | the legs, treads and wheels **animate continuously while the mobile is moving** and are still when it is not (the cycle's phase advances with the distance travelled, so a short move shows a short stride) | FAIL | not yet implemented |
| 3 | the animation is proved by pixels, not by a flag: a browser probe moves a mobile and reads the rendered leg/tread/wheel pixels at two moments **while it is in motion**, and they differ | FAIL | not yet implemented |
| 4 | the walk animation is visible on every mobile class that has legs, treads or wheels — and the 16-silhouette roster is checked | FAIL | not yet implemented |
| 5 | *Reduce motion* still freezes the cycle | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
