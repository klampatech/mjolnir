# B138 — the matrices carry a row for each of Kyle's new bars

**Lane:** infra · **Tier:** 2 · **Depends on:** B129, B130, B131, B132, B133, B134, B135, B136, B137, B139
**Scorecard:** `queue/scorecards/b138-the-matrices-carry-a-row-for-each-new-bar-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"Validate and add these as beads for the loop to fix and test."* — Kyle, 2026-12-31.

## The gap

B113's lesson, and it is the reason the bar's notification can name what to
look at: **filing a bead is half of it; the other half is a row in the two
generated reports, measured against the real thing.** The twelve level-scene beads
were in the bar's list while **neither report carried a row for them** — the bar
could have fired with the design ticked and unmeasured.

⇒ Kyle's new bars are in the bar's list from the moment this change lands, so
**the same gap opens again** unless the reports carry them. ⇒ Each new bar needs
a **measured** row: the conformance matrix for the rule-like ones (the band's
colour, the tint's hue, the frame's geometry), and the browser playtest matrix
for the ones a player sees (the walk animation, the menu's backdrop, the parallax).

## The criteria

1. the **browser playtest matrix** carries a measured row for each new player-visible bar: the walk animation, the menu covering the game screen, the in-game screen filling the window, the angle readout's band colour, the character-select tint, the parallax (B139), and the level animation/particles/lighting
2. the **conformance matrix** carries a cell for each new rule-like bar, with a Prov and a Verdict like every other row
3. every new row is measured **against the deployed tree**, and the report's `sha` is the commit that carries it
4. the rows are **not** satisfied by a flag or a class name — a row that names something a player sees is measured with the thing a player uses (a real browser, real pixels, the server's own frames)
5. the bar's notification **names the new rows**, so Kyle can see them in action — the derivation is pinned by a test
6. the matrices are regenerated and committed, and the bar's currency rule still accepts them (the reports are an ancestor of the deployed build and nothing outside `docs/playtest` changed)
