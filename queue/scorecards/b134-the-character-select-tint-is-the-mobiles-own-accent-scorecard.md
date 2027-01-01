# B134 scorecard — the character select's background tint is the mobile's own accent colour

**Bead:** `queue/b134-the-character-select-tint-is-the-mobiles-own-accent.md`
bead: B134

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the character-select background gradient is built from the picked mobile's **own accent colour** (`accent.mobile.<id>`) and reads as that colour — the tint's strength is chosen from the measurement, not left at a flat 0.32 | FAIL | not yet implemented |
| 2 | the tint is **measurable**: a probe reads the rendered background pixels (or the computed gradient stops) and asserts they carry the mobile's accent hue, not merely a shift | FAIL | not yet implemented |
| 3 | every one of the **16 mobiles** is checked, and each one's tint is **distinct** — no two mobiles wash to the same colour | FAIL | not yet implemented |
| 4 | the tint still respects the design's panel language: the panels, their titles and their text stay legible over the tint, and the tint never washes the *text* itself | FAIL | not yet implemented |
| 5 | picking a different mobile **re-tints** the background, and clearing the pick returns it to the neutral gradient | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
