# B81 — the roster shows the table HP, not the real HP

**Lane:** art · **Tier:** 2 · **Depends on:** B74, B51
**Scorecard:** `queue/scorecards/b81-the-roster-shows-the-table-hp-not-the-real-hp-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**You cannot see your damage.**

Measured by the browser playtest harness on 2026-12-29: after a shot that
dealt 104.5 damage, *"the server's HP for slot 1 was 734.7 but the roster
still shows slot 1: server hp 734.7, roster shows 1000"* — the roster
**falls back to the mobile's table HP** because the server's HP is not a
whole number.

So the HP bar in the player list never moves. You take a hit, you see
nothing, and the only feedback in the entire game is a number you have to
go looking for. The roster's delay column is likewise blank (`Delay 0` for
every row) even though the server's delay is 500 and 520.

This is the row a player reads on every single turn. It is how you know
whether you are winning.

## What must be true

1. the roster's HP is the SERVER's HP for that player — it moves the moment the player is hit
2. a fractional HP is displayed as a whole number for the text and as a fraction for the bar; the bar moves
3. the roster's delay is the SERVER's delay, not zero and not a table default
4. the roster updates on every `turn:state` and on every `battle:damage`
5. a test takes a hit and asserts the roster's rendered HP falls to the server's value
6. the gate is green

## Out of scope

the damage ARITHMETIC — that is the logic lane's; this is what the player sees.
