# B82 — the turn timer never counts down

**Lane:** art · **Tier:** 2 · **Depends on:** B57, B70
**Scorecard:** `queue/scorecards/b82-the-turn-timer-never-counts-down-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**The turn timer is stuck at 0:20.**

Measured by the browser playtest harness on 2026-12-29: *"the turn timer
read 0:20 before the 25 s wait and 0:20 after it — the client's tick never
advances, so the window is never shown running out"*. The client's tick does
not advance the countdown, so the warning never appears and the player has
no idea their turn is running out. (The server's window is real — it is the
client that never shows it. See B70 for the server half, which is the
serious one: the turn does not actually pass.)

A turn timer that does not move is worse than no timer: it says "you have
time" forever.

## What must be true

1. the turn timer counts down from the turn window's length, once per second
2. it shows the warning state before the window expires
3. it RESETS to the full window when the turn passes
4. it shows the time left for the turn that is actually yours
5. a test watches a live turn and asserts the rendered countdown decreases and then resets on the new turn
6. the gate is green

## Out of scope

what the server DOES at expiry — that is B70.
