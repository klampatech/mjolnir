# B44 — the delay must not underflow

**Lane:** logic · **Tier:** 2 · **Depends on:** B11
**Scorecard:** `queue/scorecards/b44-the-delay-must-not-underflow-scorecard.md`

## Goal

**Measured in a real browser, playing the game:** the local player fired a
shot and the HUD's delay counter read **4294967295** on the next turn.

```
before: BATTLE | Turn 5 | Delay 520 | HP 1000 | 32° full damage | Power 60
after:  BATTLE | Turn 6 | Delay 4294967295 | HP 1000 | ...
```

4294967295 is 2^32 − 1. The delay cell count went **negative and wrapped**
in an unsigned 32-bit word. Whatever consumes the delay will now read a
player as having four billion delay cells.

The delay economy is one of the three things this project exists to
reconstruct (legal-stance §2: "the delay economy" is *the original's
rules, reconstructed*), so a delay that underflows is a rules bug, not a
cosmetic one.

## Where it probably is

- `shared/turn.js` — the delay arithmetic and the true-angle band.
- `server/room.js` — the per-slot delay cells (`room.delays`).
- The shot resolution path: the delay the turn *costs* is deducted from
  the player's cells, and the player with the lowest cells fires first.

## Acceptance criteria — every one must PASS

1. **the delay never goes below zero**: a test fires a shot whose cost
   exceeds the player's cells and asserts the resulting delay is `0`, not
   `4294967295` and not `-1`
2. **the wrap is gone**: a test asserts the delay is always a
   non-negative integer less than 2^32, at every point in the turn queue
3. **the turn order still follows the rules**: with two players whose
   cells differ, the lower one fires first, and a player at 0 cells does
   not starve
4. **the HUD shows what the server says**: the client's delay display
   renders the server's value verbatim — it must not compute its own
5. **the browser proves it**: the Playwright probe plays a real shot and
   asserts the HUD's delay is a sane number after the turn advances, with
   zero console errors
6. **the gate is green**

## Files (the ownership boundary)

- `shared/turn.js`, `shared/*.js` — the delay arithmetic
- `server/room.js`, `server/server.js` — the per-slot cells
- `tests/turn.test.mjs` — the assertions
- `client/ui/hud.js` — only if the client is computing a delay it should
  not (it must not)

**Do not** change the shot's delay cost to make the test pass: the cost is
a rule, measured from the original (spec.md §3). Fix the arithmetic.

## Out of scope

- The wind, the weather, the items, the aim bands — other beads.
- Anything in `client/ui/` beyond reading the server's value.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
