# B51 — the match declares a winner

**Lane:** logic · **Tier:** 2 · **Depends on:** B20 (turn loop), B49
**Scorecard:** `queue/scorecards/b51-the-match-declares-a-winner-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine game gap found by the sweep.

## The gap

`server/server.js` never calls `winnerOf` (the last-standing victory rule
in `shared/damage.js`) and never emits a `result` frame, so a match is
never decided: the results screen is never reached in a live run and the
flow `… → battle → results → lobby` (B50 matrix #1/#7/#17/#18/#31) is
blocked. B47 recorded the same gap as a FAIL-with-reason in its scorecard
(the art lane could not touch `server/`).

## What must be true

1. When a combatant's HP reaches 0 and no living opponent remains, the
   server declares the winner and emits a `result` frame (the payload the
   results screen reads: winner, score, gold).
2. The turn queue stops; the results screen is reached from the server's
   `result` event (the client side is already wired — B47 #5).
3. The victory rule cites its provenance (`shared/damage.js` `winnerOf`,
   last-standing); no invented rule.

## Out of scope

- Matchmaking (B49's out). The art/HUD (B45/B46). The client results
  component (B47 #5 — already renders a server payload).

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>