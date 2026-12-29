# B79 — firing charges the shooter's delay

**Lane:** logic · **Tier:** 2 · **Depends on:** B11, B44, B43
**Scorecard:** `queue/scorecards/b79-firing-charges-the-shooters-delay-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**Firing takes the shooter's delay away instead of charging it.**

The spec's delay economy is an **accumulator**, and the turn order is
sorted **ascending** by it, so the LOWEST delay acts first. Firing must push
the shooter's delay **UP** by the shot's cost, which drops the shooter down
the order. Our `server/room.js` `applyShotDelay()` calls
`deductDelay(this.delays, player.slot, cost)` — it **subtracts** the cost, so
the shooter moves **up** the ascending order and fires again immediately.

Measured by the browser playtest harness on 2026-12-29: *"after 16 shots the
turn passed to the other player 9 times and stayed with the shooter 7
times"* (`long-turn3-item: slot 0 is still active`, `long-turn5-hit: slot 1
is still active`). In a duel the turn order is the whole rhythm; a player
who keeps the turn is a game that never gets going.

The formula itself is also wrong. The spec's measured row is

    Delay = 10 x (base + ((400 - timer) / 20) x perSecond + shotCost + itemTerm)

(`ComputeTurnDelay.c:110,135`, `CommitTurnDelay.c:103`). Ours returns the
**unscaled** sum and has no timer term at all, so the clock never changes
anybody's place in the order. The spec's `base` is 480-550 per mobile; our
table's base values are an order of magnitude smaller.

The spec also says: a consumed turn writes `0xffffffff` into the cell, the
sort is re-done **continuously** rather than once per turn, and the sort adds
the local player's pending-shot delay before sorting and removes it after —
a *preview* of where the shot would place them.

## What must be true

1. firing ADDS the shot's cost to the shooter's accumulated delay, so the shooter falls DOWN the ascending turn order
2. the delay cell is the spec's formula: `10 x (base + ((400 - timer) / 20) x perSecond + shotCost + itemTerm)` — the `x 10` scale and the timer term are both present
3. the table's per-mobile `base` values are reconciled with the spec's 480-550 range, and the reconciliation is recorded in the spec
4. a turn that has been taken writes the `0xffffffff` consumed sentinel into the cell, and the sentinel sorts last so a player cannot act twice in a round
5. the turn order is re-sorted every tick, not once per turn
6. the sort PREVIEWS the pending shot: the shooter's pending-shot delay is added before the sort and removed after
7. a test fires a shot and asserts the shooter's delay went UP by the shot's cost and that the other player is now next in the order
8. a test asserts that in a two-player duel the turn alternates unless the delay arithmetic says otherwise
9. the gate is green

## Out of scope

the shot itself and its cost — the cost table is right; the ARITHMETIC that spends it is not.
