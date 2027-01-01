# B133 scorecard — the angle readout is coloured by the optimal band

**Bead:** `queue/b133-the-angle-readout-is-coloured-by-the-optimal-band.md`
bead: B133
**PR:** #316
**Merge sha:** f517d76eacf1211d780ad6d479fed6d522f1a82f
**Verdict:** closed — merged with the gate green at d1f537b (local-CI marker written 2027-01-01T02:14:15-06:00; first run was a parallel-probe load flake on B137.3/B81.4, re-run green); merge commit f517d76

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the angle readout's **text colour follows the band state** — the band colour (`accent.heal`) when the shot is in the true-angle band, the out-of-band colour (`accent.danger`) when it is not | PASS | `client/ui/aim.js` refresh()/render() set the readout colour from `markerColorFor()` — the same tokens `bandStateFor()`/`markerColorFor()` drive the label; probe: at angle 10 computed colour rgb(255, 46, 99) = accent.danger, at 30 rgb(124, 227, 139) = accent.heal |
| 2 | it uses the **existing** `bandState()` and the existing `data-state` attribute — no second source of truth for the band | PASS | colour derives from the existing `bandStateFor()`/`markerColorFor()` path (same `isFalseAngle` source as `data-state`); `client/ui/hud.js` no longer overrides the readout colour (the `design.sun` line is removed), so there is exactly one source |
| 3 | the readout shows the **true** band, not the aim clamp: the `18-40` in the readout is the band, and the out-of-band state is provably the out-of-band state | PASS | readout prints `getTrueAngleBand` min–max, never `getAimClamp`; probe (typeId 0, band 25–40 inside clamp 10–55): text "10° (25-40)" with `data-state="out-of-band"` and "30° (25-40)" with `data-state="in-band"` |
| 4 | a browser probe asserts the colour: with the aim inside the band the readout's computed colour is the band's, and with the aim outside it is the out-of-band colour | PASS | `tests/browser/b133_probe.py` + `tests/b133-angle-readout-band.test.mjs` (B133.4): in-band computed colour = accent.heal, out-of-band (angles 10 and 50) = accent.danger, label colour identical, zero page errors; 3/3 node tests pass |
| 5 | the colour is legible against the HUD panel in both states — the contrast is measured, not assumed | PASS | probe measures WCAG contrast against the panel paint (`ui.battleInk` mixed 93% over the dark scene): accent.heal 11.4, accent.danger 5.02 — both ≥ 4.5, reported in the probe JSON |

**PR:** —
**Merge sha:** —
**Verdict:** —
