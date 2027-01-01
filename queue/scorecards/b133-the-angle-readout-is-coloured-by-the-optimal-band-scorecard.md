# B133 scorecard — the angle readout is coloured by the optimal band

**Bead:** `queue/b133-the-angle-readout-is-coloured-by-the-optimal-band.md`
bead: B133

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the angle readout's **text colour follows the band state** — the band colour (`accent.heal`) when the shot is in the true-angle band, the out-of-band colour (`accent.danger`) when it is not | FAIL | not yet implemented |
| 2 | it uses the **existing** `bandState()` and the existing `data-state` attribute — no second source of truth for the band | FAIL | not yet implemented |
| 3 | the readout shows the **true** band, not the aim clamp: the `18-40` in the readout is the band, and the out-of-band state is provably the out-of-band state | FAIL | not yet implemented |
| 4 | a browser probe asserts the colour: with the aim inside the band the readout's computed colour is the band's, and with the aim outside it is the out-of-band colour | FAIL | not yet implemented |
| 5 | the colour is legible against the HUD panel in both states — the contrast is measured, not assumed | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
