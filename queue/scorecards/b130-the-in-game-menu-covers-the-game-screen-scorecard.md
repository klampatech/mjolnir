# B130 scorecard — the in-game menu covers the game screen — no HUD behind the settings

**Bead:** `queue/b130-the-in-game-menu-covers-the-game-screen.md`
bead: B130

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the in-game settings and pause overlays are **opaque over the game screen** — the HUD is not visible through them (a backdrop or an opaque screen background, not `rgba(0,0,0,0)`) | FAIL | not yet implemented |
| 2 | the HUD is **hidden** (not merely covered) while an in-game menu is open, so it cannot bleed through a translucent backdrop either | FAIL | not yet implemented |
| 3 | the three settings panels (Sound / Display / Controls) and the *Back* and *Save changes* buttons sit **within the menu's own bounds** and overlap neither the HUD nor each other | FAIL | not yet implemented |
| 4 | a browser probe asserts it: with the settings open over a live match, **no HUD element is visible** — every HUD panel is hidden or fully covered — and the menu's own panels have no pairwise overlap | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
