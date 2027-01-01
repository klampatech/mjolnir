# B138 scorecard — the matrices carry a row for each of Kyle's new bars

**Bead:** `queue/b138-the-matrices-carry-a-row-for-each-new-bar.md`
bead: B138

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the **browser playtest matrix** carries a measured row for each new player-visible bar: the walk animation, the menu covering the game screen, the in-game screen filling the window, the angle readout's band colour, the character-select tint, the parallax, and the level animation/particles/lighting | FAIL | not yet implemented |
| 2 | the **conformance matrix** carries a cell for each new rule-like bar, with a Prov and a Verdict like every other row | FAIL | not yet implemented |
| 3 | every new row is measured **against the deployed tree**, and the report's `sha` is the commit that carries it | FAIL | not yet implemented |
| 4 | the rows are **not** satisfied by a flag or a class name — a row that names something a player sees is measured with the thing a player uses (a real browser, real pixels, the server's own frames) | FAIL | not yet implemented |
| 5 | the bar's notification **names the new rows**, so Kyle can see them in action — the derivation is pinned by a test | FAIL | not yet implemented |
| 6 | the matrices are regenerated and committed, and the bar's currency rule still accepts them (the reports are an ancestor of the deployed build and nothing outside `docs/playtest` changed) | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
