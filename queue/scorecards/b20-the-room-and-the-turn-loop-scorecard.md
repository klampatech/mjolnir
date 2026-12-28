# B20 scorecard — the room and the turn loop

**Bead:** `queue/b20-the-room-and-the-turn-loop.md`
bead: B20
**Lane:** logic · **Tier:** 2 · **Depends on:** B11, B12, B19
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the room holds up to 8 players and refuses a ninth: a test asserts that eight joins succeed, that the ninth is rejected with a named error, and that the rejection leaves the room unchanged | ☐ | |
| 2 | teams, tank select, team change, ready and item lock are room features: a test asserts each of the five is a room operation with an observable effect, and that a team change moves the player and that ready is per-player and settable independently | ☐ | |
| 3 | the item lock is a match-setup toggle and not a weather event: a test asserts that toggling item lock changes a room flag and that the room's active weather effect is unchanged by it, and that no weather module is consulted | ☐ | |
| 4 | the turn window is 400 ticks = 20 s at 20 Hz: a test asserts the exported tick budget is exactly 400, that the window's duration is exactly 20 seconds at the 20 Hz tick rate, and that a time warning fires exactly on tick 400 and not on tick 399 | ☐ | |
| 5 | the turn counter comes from the server, not the client: a test asserts that a client-supplied turn counter in an inbound message is ignored — the room's counter advances only from the server's own state, and the client's value does not change it | ☐ | |
| 6 | the client raises a notice 10 turns before the limit: a test asserts the room exposes a "turns remaining" notice exactly when the remaining turns reach the limit minus 10, and not at limit minus 9 | ☐ | |
| 7 | the turn order is re-sorted by delay every tick, and equal delays keep the existing order: a test asserts that after one player's delay changes mid-turn the order array is permuted at the next tick, that the delay values themselves are untouched by the sort, and that two players with equal delays keep their existing relative order | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
