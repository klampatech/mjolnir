# B131 scorecard — the in-game screen fills the window — no gradient padding, and it scales

**Bead:** `queue/b131-the-in-game-screen-fills-the-window.md`
bead: B131

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the in-game screen fills the viewport — the menu gradient is **not visible** around the battle screen at any viewport size, and there is no top or bottom padding | FAIL | not yet implemented |
| 2 | the battle frame **scales** with the viewport: the HUD's outer panels (the turn timer, the power panel, the moon disk) are fully on screen and fully inside the frame at 1024×768, 1280×720, 1440×900, 1550×1150 and 1920×1080 | FAIL | not yet implemented |
| 3 | the HUD's own layout is re-measured at each of those five sizes, and the repo's pairwise text-rect overlap test is **empty at every one** | FAIL | not yet implemented |
| 4 | the canvas backing store scales with the frame, so the scene is not letterboxed or stretched | FAIL | not yet implemented |
| 5 | the *Reduce motion* and *Animated backgrounds* settings still work at every size | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
