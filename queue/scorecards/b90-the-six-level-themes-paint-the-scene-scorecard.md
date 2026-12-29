# B90 scorecard — the six level themes paint the scene

**Bead:** `queue/b90-the-six-level-themes-paint-the-scene.md`
bead: B90
**Lane:** art · **Depends on:** B89

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the six themes are generated art data from `art/pack/roster-2026-12-29/level-themes.json` by a deterministic script, never hand-edited, and each carries the sky's five stops, the sun colour, the hills colour and the shadow colour |  |  |
| 2 | every one of the game's eleven maps names one of the six themes, and no map is left without one |  |  |
| 3 | the battle scene draws the theme's sky gradient, its sun disc, its hill silhouette and its shadow colour, and the parallax layers read the current map's theme rather than a hard-coded palette sky |  |  |
| 4 | two clients in one room paint the same theme — the theme the client paints is the theme the server's map names |  |  |
| 5 | the sky is built from the theme's five stops by parsing the gradient; six skies are not hard-coded |  |  |
| 6 | the mobile's drop shadow colour is the current theme's shadow colour and changes with the map, proven by a test that switches maps and reads the colour the renderer used |  |  |
| 7 | six committed screenshots — one per theme, taken in a real browser against a live match — plus a committed contact sheet |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
