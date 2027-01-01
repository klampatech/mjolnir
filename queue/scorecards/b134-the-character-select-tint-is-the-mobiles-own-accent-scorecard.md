# B134 scorecard — the character select's background tint is the mobile's own accent colour

**Bead:** `queue/b134-the-character-select-tint-is-the-mobiles-own-accent.md`
bead: B134
**PR:** #318
**Merge sha:** ed78130c57c2020b441e4eed8f0b4f522d6dd117
**Verdict:** closed — merged with the gate green at e2663f3 (local-CI marker written 2027-01-01T02:34:53-06:00); merge commit ed78130

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the character-select background gradient is built from the picked mobile's **own accent colour** (`accent.mobile.<id>`) and reads as that colour — the tint's strength is chosen from the measurement, not left at a flat 0.32 | PASS | `client/ui/readyRoom.js` TINT_STRENGTH = "0.75" — the accent at 3× the gradient's share, so the backdrop reads as the mobile's own colour; the probe measures the rendered backdrop pixel as carrying the accent (hue shift 1.7°, colour distance < 0.35) at that strength |
| 2 | the tint is **measurable**: a probe reads the rendered background pixels (or the computed gradient stops) and asserts they carry the mobile's accent hue, not merely a shift | PASS | `tests/browser/b134_probe.py`: the tint layer's computed background-color equals the picked mobile's accent rgb resolved in-page from the palette (computed gradient stop) for all 16, and one rendered backdrop pixel is sampled (screenshot at an uncovered point) and asserted to carry the accent hue (≤ 30° shift) |
| 3 | every one of the **16 mobiles** is checked, and each one's tint is **distinct** — no two mobiles wash to the same colour | PASS | the probe picks all 16 mobiles in turn and asserts each computed tint equals its own accent; all 16 colours are distinct (probe JSON `tints`, 16 entries, 16 unique) |
| 4 | the tint still respects the design's panel language: the panels, their titles and their text stay legible over the tint, and the tint never washes the *text* itself | PASS | the tint layer is pointer-events:none (probe asserts per mobile) and sits behind the panels; the title keeps its own colour (asserted ≠ accent); the B96 legibility suite (recomputed with the new 0.75 constant) passes 8/8 — every panel text ≥ 4.5 contrast over the tinted backdrop |
| 5 | picking a different mobile **re-tints** the background, and clearing the pick returns it to the neutral gradient | PASS | the probe re-tints live (pick 0 → pick 1 changes the computed colour, asserted ≠); the neutral branch is pinned by the unit test (no pick → transparent tint, strength 0). DECISION: the live room always carries a pick — the server defaults typeId 0 (bastion) at room creation and there is no clear control — so "clearing" is represented by the no-pick state, verified in `tests/b134-accent-tint.test.mjs` B134.2, not reachable in the live room |

**PR:** —
**Merge sha:** —
**Verdict:** —
