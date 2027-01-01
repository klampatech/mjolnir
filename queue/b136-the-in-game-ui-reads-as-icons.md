# B136 — the in-game UI reads as icons, and the power gauge is styled to the aesthetic

**Lane:** art · **Tier:** 2 · **Depends on:** B131, B130
**Scorecard:** `queue/scorecards/b136-the-in-game-ui-reads-as-icons-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"Clean up the in game UI a bit or use more icons instead of words all over. Power bar gauge looks like it could use some extra styling to fit the aesthetic"*

## The gap

The battle HUD is **mostly words**: `Help`, `Pause`, `Chat`, `Spectate`,
`Options`, `Turn order`, `Player`, `now`, `Power`, `Slice`, `Skip`, `Fire`,
`Empower`, `HP`, `No shield`, `Delay`, `Items`, `Moon disk`, `No moon shift`,
`Wind`, `Blowing calm`, `full damage` — plus the whole key-hint block
(`Angle ArrowUp / ArrowDown`, `Move ArrowLeft / ArrowRight`, `Fire Space`,
`Items F1…F6`).

⇒ The key-hint block is the worst of it: **B116 added it**, and it is 14 words
plus 14 keycaps sitting in the middle of the play area. It is also what widened
the controls toolbar to ~370 px and pushed `Spectate` into the turn timer (B126's
P10 defect). ⇒ **The toolbar's width is a symptom of the words, not of the
layout.**

⇒ The **power gauge** is the one instrument with a real aesthetic: a flat green
fill on a black track with tick marks and a scale (`0 · 100 · 200 · 300 · 400`),
where the design's language is cut-paper panels, the inverted drop shadow and the
named motion.

## The criteria

1. the in-game HUD's **controls are icons**, not words — the toolbar (help, pause, chat, spectate, options) and the action buttons (skip, fire) carry a drawn glyph plus an accessible name, and the words are gone from the frame
2. the **key-hint block** is replaced by the same icons — the bindings are discoverable from the glyph's tooltip or its accessible name, not printed across the play area — and the toolbar's measured width drops as a result
3. the **power gauge** is styled to the design's language: the cut-paper panel, the inverted drop shadow, the named motion, and the scale marks that belong to the shot type's own range
4. every icon is drawn by the art pipeline from the palette tokens — no ad-hoc SVG, no emoji, no text glyph
5. the icons keep their accessible names and their keyboard bindings — the HUD still works with no mouse, and a probe asserts the accessible name of every control
6. the HUD's panels stay inside the frame and the pairwise text-rect overlap test is empty at the five viewport sizes (B131)
