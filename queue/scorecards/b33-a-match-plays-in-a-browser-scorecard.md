# B33 scorecard — a match plays in a browser

**Bead:** `queue/b33-a-match-plays-in-a-browser.md`
bead: B33
**Lane:** logic · **Tier:** 1 · **Depends on:** B32, B20
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a browser opens the game and reaches the room: a headless browser loads the served URL, the test asserts **no console error**, **no page error**, and **no failed request**, and that the client connected — the connection state the shell publishes reaches "connected" | ☐ | |
| 2 | the match starts and the turn order is real: the test drives a client into a room, readies up, and asserts the server's `turn:order` names the players **in delay order** — the order the rules specify, not the order they joined | ☐ | |
| 3 | a shot is fired and it is the server's decision: the test fires a shot through the client's own aim path (`emitAim` → the protocol), and asserts the **server** answers with `turn:shot` and `turn:state` — the client sends an *intent*, and the projectile's launch, flight and landing are the server's | ☐ | |
| 4 | the shot lands and the terrain changes: the test asserts a crater operation reaches the client, and that the terrain the client renders is **the terrain the server holds** — the two agree, byte for byte on the grid, after the shot | ☐ | |
| 5 | the canvas is not blank: the test asserts the rendered canvas has **non-background pixels** — the game drew something — and that the renderer in use is **Canvas 2D** by default, and that `?renderer=three` behind the flag does not change that default | ☐ | |
| 6 | it is repeatable: the test runs the whole scenario **twice** and asserts the two runs are identical — the simulation is deterministic, and a test that passes only once is not a test | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
