# B94 scorecard — the game is a full screen

**Bead:** `queue/b94-the-game-is-a-full-screen.md`
bead: B94
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the app fills the viewport — no page scrollbar, no letterbox bar, no dead area above, below or beside the game — measured in a real browser at 1280×720, 1440×900, 1920×1080 and 1280×1600 |  |  |
| 2 | the design's 1280×720 stage scales to FIT the viewport (contain, never cropped) and stays centred, so the game is the same 16:9 frame at every window size |  |  |
| 3 | the menu background covers the whole viewport, so the area around the frame is the same scene and not a black gutter |  |  |
| 4 | the canvas backing store is sized by devicePixelRatio and re-rasterised on resize and on zoom — a test asserts the store is cssWidth × dpr wide and that a resize changes it |  |  |
| 5 | the ready room, the HUD and the menus scale WITH the frame and their design coordinates still land where the design puts them — B65's and B67's rect assertions still pass at every size |  |  |
| 6 | the `Fullscreen` setting is wired to the browser's Fullscreen API (decision: wired — the game fills the browser window by default, the toggle means OS-level fullscreen) |  |  |
| 7 | four committed screenshots — 1280×720, 1440×900, 1920×1080, 1280×1600 — showing no dead space at any of them |  |  |
| 8 | the gate is green |  |  |

**Decisions taken:** the frame scales to fit (contain), not to cover; the
`Fullscreen` checkbox is wired to the browser's Fullscreen API rather than
removed.

**PR:** —
**Merge sha:** —
**Verdict:** —
