# B55 scorecard — the out-of-match screens

**Bead:** `queue/b55-the-out-of-match-screens.md`
bead: B55
**Lane:** art · **Tier:** 2 · **Depends on:** B54, B27, B40, B47

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the log-in screen is the design's: a screenshot shows the Mjölnir wordmark in Rowdies 700 at 110 px, the panel with Player ID and Password, the commit `Log in` and the primary `Create account`, and the two flanking silhouettes; a test asserts Enter submits and an error renders under the field |  |  |
| 2 | the server select screen exists and is reachable: the registry lists it with its own id namespace, the flow reaches it from the title screen and it leads to the lobby, and the test that pins the screen list is updated in the same commit with no existing id renamed, moved or removed |  |  |
| 3 | the population bar is the server's: the bar and its percentage come from the server's payload, a full server's Join is disabled in the DOM, and the client computes no percentage of its own |  |  |
| 4 | the lobby is the design's: six room cards in two columns, the friends panel on the right, the chat at the bottom-left and the action block — a screenshot and a test assert each panel's position and contents |  |  |
| 5 | a playing room is dimmed and locked, and a test asserts it |  |  |
| 6 | the ready room is the design's: the 4x2 slot grid, the stage panel, the mobile-and-items panel, the chat, the turn time, the items strip and the commit `Ready` — a screenshot and a test assert the grid and the team-coloured name plates |  |  |
| 7 | B27's seven features all survive: the map, the mode, the players and their teams, the tank choice, the item lock and the ready state — the existing B27 test passes unchanged and the item lock is still there |  |  |
| 8 | every value is the server's: the room list, the player counts, the presence, the chat, the turn time and the item slots all read the server's payload, and the client computes nothing durable |  |  |
| 9 | the background is the design's: each of the four screens sits on the rotating gradient with the drifting icon pattern and picks its own icon — hammer, globe, chat bubble, flag |  |  |
| 10 | no sample copy ships: no `Thor`, `Shellback`, `Driftlog`, `Coconaut`, `Coconut Cove`, `Tide Pool`, `Ember Reef`, `Wreck Bay`, `Vine Canopy`, `Moonrise`, `Driftwood Isle`, `Skull Rocks`, `Low Tide`, `Vine Gap` or `Twin Peaks` appears on a screen |  |  |
| 11 | the layout holds at 1280x720 and 1920x1080 and no screen scrolls horizontally |  |  |
| 12 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
