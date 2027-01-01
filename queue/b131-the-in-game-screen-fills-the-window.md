# B131 — the in-game screen fills the window — no gradient padding, and it scales

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b131-the-in-game-screen-fills-the-window-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"In game top and bottom padding showing the gradient background don't need to be there. We should just see the full in game screen."*

## The gap

Measured live (2026-12-31): the battle screen's frame is a **fixed
`1440 × 810` box**, centred in the viewport, at every window size:

| viewport | frame | gradient padding |
|---|---|---|
| 1440×900 | 0,45 · 1440×810 | 45px top and bottom |
| 1550×1150 | 55,170 · 1440×810 | **170px** top and bottom |
| 1920×1080 | 240,135 · 1440×810 | 135px top and bottom |
| 1280×720 | −80,−45 · 1440×810 | **overflows** — clipped at the edges |
| 1024×768 | −208,−21 · 1440×810 | **overflows** — clipped |

⇒ **Two defects in one.** On a larger window the dusk→plum→clay *menu* gradient
shows around the game (Kyle's top and bottom bands); on a smaller window the
frame is **clipped** and the HUD's outer panels are cut off. The frame does not
scale with the viewport at all — `getBoundingClientRect()` returns the same
`1440 × 810` at every size.

## The criteria

1. the in-game screen fills the viewport — the menu gradient is **not visible** around the battle screen at any viewport size, and there is no top or bottom padding
2. the battle frame **scales** with the viewport: the HUD's outer panels (the turn timer, the power panel, the moon disk) are fully on screen and fully inside the frame at 1024×768, 1280×720, 1440×900, 1550×1150 and 1920×1080
3. the HUD's own layout is re-measured at each of those five sizes, and the repo's pairwise text-rect overlap test is **empty at every one**
4. the canvas backing store scales with the frame, so the scene is not letterboxed or stretched
5. the *Reduce motion* and *Animated backgrounds* settings still work at every size
