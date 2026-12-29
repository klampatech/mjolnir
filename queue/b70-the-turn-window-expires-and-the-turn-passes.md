# B70 — the turn window expires and the turn passes

**Lane:** logic · **Tier:** 2 · **Depends on:** B43
**Scorecard:** `queue/scorecards/b70-the-turn-window-expires-and-the-turn-passes-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

When the 20-second turn window expires, **nothing happens**.

`server/room.js` `tick()` counts `windowTick` and sets
`this.turnExpired = true` when it reaches `TURN_WINDOW_TICKS`. Nothing
anywhere reads it: `grep -rn turnExpired server/ client/ shared/` finds only
the set, the reset, and the two places the flag is copied into a snapshot.
`server/server.js` `tick()` returns it and moves on. **The turn never passes.**

So a player who does not fire is stuck on their turn forever — the timer
runs down, the warning fires, and the game sits there. That is the single
worst failure a player can hit, and it is the first thing you hit when you
stop paying attention.

The original passes the turn on the timeout and charges the timeout cost
(U6).

## What must be true

1. when the turn window expires the SERVER passes the turn to the next player and tells both clients
2. the client shows the turn has passed — the active player changes and the other player's controls become live
3. the timeout cost is taken from the player who let the window expire, per the spec's U6 row; if the spec does not establish the cost, the cost is ZERO and that is recorded as an explicit adaptation, not a guess
4. the expired player's shot is NOT taken — no shot is fired on their behalf
5. a test drives a real turn to expiry (the server's own tick, no sleeping 20 s) and asserts the turn passed, the cost was charged, and no shot was fired
6. the expired turn does not end the match early — the match continues to the next player
7. the gate is green

## Out of scope

the warning at 400 ticks — that already fires.
