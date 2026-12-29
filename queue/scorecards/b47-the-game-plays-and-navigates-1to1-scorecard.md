# B47 scorecard — the-game-plays-and-navigates-1to1

**Bead:** `queue/b47-the-game-plays-and-navigates-1to1.md`
**Lane:** art

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the flow is the original's flow: title -> lobby -> room -> battle -> results -> lobby, all reachable | | |
| 2 | the lobby is a real lobby: it lists the rooms, shows the player count, and a player can join and leave | | |
| 3 | the room screen is the original's room: the seven B27 features, arranged the way the original arranges them | | |
| 4 | the battle screen is the original's battle: a test asserts a row for each piece of information the original shows during a turn | | |
| 5 | the results screen is real: the score, the winner, the gold, a way back, and it reads the server's payload | | |
| 6 | the controls are the original's controls: pointer aim, chat focus, Escape for the overlays, the pause overlay pauses | | |
| 7 | a person can finish a match: the probe plays one end to end and reaches the results screen | | |
| 8 | the gate is green | | |

**The gap being closed, measured:** the flow is title -> loading -> readyRoom -> battle: the results screen is not in the path and the lobby (roomList) is unreachable.
