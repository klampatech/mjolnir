# B96 scorecard — the character select tints the background

**Bead:** `queue/b96-the-character-select-tints-the-background.md`
bead: B96
**Lane:** art · **Depends on:** B89

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | picking a mobile tints the background with that mobile's own signature colour, read from the art data (B89's `accent.mobile.<id>`), never from a second copy of the colours in the UI code |  |  |
| 2 | it is a background treatment only: the panels, text and buttons keep the palette's colours, and the text on the tinted background measures WCAG AA 4.5:1 — asserted by a test |  |  |
| 3 | "Random" tints with the random pick's actual colour, not a neutral |  |  |
| 4 | the tint eases in over a few hundred milliseconds and eases out when the pick changes |  |  |
| 5 | it is the local player's pick that tints the background; the other player's pick stays on their card |  |  |
| 6 | committed screenshots of the ready room with two different mobiles picked — the two backgrounds visibly differ — plus a test that picks a mobile and asserts the background's computed colour is that mobile's colour |  |  |
| 7 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
